import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import toast from "react-hot-toast";
import { useLanguage } from "@/components/language-provider";
import { alertDialog } from "@/components/ui/confirm-dialog";
import { authFetch } from "@/lib/auth/client";
import { confirmMxReplacement } from "./api";
import type { DnsAuthRecord, Domain, DomainDnsCache, DomainDnsView, ReceivingProvider, SendingProvider } from "./types";

/**
 * One domain's DNS view and the changes made to it. The view is kept for the whole visit and only asked for again
 * after a change or a recheck, so going back to a domain shows it at once.
 */
export function useDomainDns(id: string | undefined) {
  const { t } = useLanguage();
  const qc = useQueryClient();
  const [setupRecord, setSetupRecord] = useState<DnsAuthRecord | null>(null);
  const [setupMessage, setSetupMessage] = useState<string | null>(null);
  // Bumped after an explicit recheck so the open provider setup loads again.
  const [recheckVersion, setRecheckVersion] = useState(0);

  const fetchDns = async (domainId: string, recheck = false, providers = false) => {
    const res = await authFetch(`/api/domains/${domainId}/dns${recheck ? "?recheck=true" : ""}${providers ? "&providers=recheck" : ""}`);
    const json = (await res.json()) as { domain?: Domain; dns?: DomainDnsView; error?: string };
    if (!res.ok || !json.domain || !json.dns) throw new Error(json.error ?? t("domains.dnsLoadFailed"));
    return { domain: json.domain, dns: json.dns };
  };
  const view = useQuery({ queryKey: ["domain-dns", id], queryFn: () => fetchDns(id!), enabled: !!id, staleTime: Infinity, gcTime: Infinity });
  const loadDns = async (domainId: string, recheck = false, providers = false) => {
    const data = await fetchDns(domainId, recheck, providers);
    qc.setQueryData(["domain-dns", domainId], data);
    setSetupMessage(null);
    return data;
  };

  const [sendingBusy, setSendingBusy] = useState(false);
  const [sendingMessage, setSendingMessage] = useState<string | null>(null);

  const changeSendingProvider = async (provider: SendingProvider) => {
    if (!id) return;
    setSendingBusy(true);
    setSendingMessage(null);
    try {
      const put = async (replaceMx: boolean) => {
        const res = await authFetch(`/api/domains/${id}/sending`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider, replaceMx }),
        });
        return { res, json: (await res.json()) as { warning?: string; error?: string; code?: string; records?: { content: string; priority: number }[] } };
      };
      let { res, json } = await put(false);
      // Cloudflare sending refuses while another service's MX records exist.
      if (await confirmMxReplacement(res, json)) ({ res, json } = await put(true));
      if (!res.ok) throw new Error(json.error ?? t("domains.sendingChangeFailed"));
      if (json.warning) setSendingMessage(json.warning);
      await loadDns(id, true);
      qc.invalidateQueries({ queryKey: ["domains"] });
    } catch (error) {
      setSendingMessage(error instanceof Error ? error.message : t("domains.sendingChangeFailed"));
    } finally {
      setSendingBusy(false);
    }
  };

  const [receivingBusy, setReceivingBusy] = useState(false);
  const [receivingMessage, setReceivingMessage] = useState<string | null>(null);

  const changeReceivingProvider = async (provider: ReceivingProvider) => {
    if (!id) return;
    setReceivingBusy(true);
    setReceivingMessage(null);
    try {
      const res = await authFetch(`/api/domains/${id}/receiving`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? t("domains.receivingChangeFailed"));
      await loadDns(id, true);
      qc.invalidateQueries({ queryKey: ["domains"] });
    } catch (error) {
      setReceivingMessage(error instanceof Error ? error.message : t("domains.receivingChangeFailed"));
    } finally {
      setReceivingBusy(false);
    }
  };

  /** True when the record was set up, so a run over several stops at the first failure. */
  const setupDns = async (record: DnsAuthRecord) => {
    const dnsView = view.data;
    if (!dnsView) return false;
    setSetupRecord(record);
    setSetupMessage(null);
    try {
      const post = async (replaceMx: boolean) => {
        const res = await authFetch(`/api/domains/${dnsView.domain.id}/dns/setup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ record, replaceMx }),
        });
        return {
          res,
          json: (await res.json()) as {
            domain?: Domain;
            dns?: DomainDnsView;
            error?: string;
            code?: string;
            records?: { content: string; priority: number }[];
          },
        };
      };
      let { res, json } = await post(false);
      if (await confirmMxReplacement(res, json)) ({ res, json } = await post(true));
      if (!res.ok) throw new Error(json.error ?? t("domains.dnsSetupFailed"));
      let checked = json.dns;
      if (json.domain && json.dns) {
        const updated = { domain: json.domain, dns: json.dns };
        qc.setQueryData<DomainDnsCache[string]>(["domain-dns", dnsView.domain.id], (current) => ({ ...updated, dns: { ...updated.dns, setup: current?.dns.setup } }));
      } else checked = (await loadDns(dnsView.domain.id, true)).dns;
      const result = checked?.audit?.[record];
      if (result) {
        const values = { label: result.label };
        const options = { id: `dns-setup-${record}`, duration: 8000 };
        if (result.status === "ok") toast.success(t("domains.recordReady", values), options);
        else if (result.inZone === false) toast.error(t("domains.recordNotAdded", values), options);
        else toast(t("domains.recordPending", values), options);
      }
      qc.invalidateQueries({ queryKey: ["domains"] });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : t("domains.dnsSetupFailed");
      setSetupMessage(message);
      toast.error(message, { id: `dns-setup-${record}`, duration: 8000 });
      return false;
    } finally {
      setSetupRecord(null);
    }
  };

  const refreshDns = async () => {
    if (!id) return;
    try {
      await loadDns(id, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : t("domains.dnsLoadFailed");
      setSetupMessage(message);
      toast.error(message);
    }
    qc.invalidateQueries({ queryKey: ["domains"] });
  };

  const recheck = useMutation({
    mutationFn: (domainId: string) => loadDns(domainId, true, true),
    onSuccess: ({ dns }, domainId) => {
      const records = Object.values(dns.audit ?? {});
      const waiting = records.filter((item) => item.inZone).map((item) => item.label);
      const absent = records.filter((item) => item.inZone === false).map((item) => item.label);
      if (absent.length) toast.error(t("domains.recordsNotInZone", { list: absent.join(", ") }), { id: "dns-recheck", duration: 8000 });
      else if (waiting.length) toast(t("domains.recordsPending", { list: waiting.join(", ") }), { id: "dns-recheck", duration: 8000 });
      else toast.success(t("domains.dnsChecked"), { id: "dns-recheck" });
      setRecheckVersion((current) => current + 1);
      qc.invalidateQueries({ queryKey: ["domains"] });
      qc.invalidateQueries({ queryKey: ["receiving-status", domainId] });
      qc.invalidateQueries({ queryKey: ["sending-status", domainId] });
    },
    onError: (error) => void alertDialog(error.message),
  });

  return {
    view, recheck, recheckVersion, refreshDns, setupDns, setupRecord, setupMessage,
    changeSendingProvider, sendingBusy, sendingMessage,
    changeReceivingProvider, receivingBusy, receivingMessage,
  };
}
