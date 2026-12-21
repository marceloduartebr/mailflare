#!/usr/bin/env node
/**
 * Merges mailflare.config.json entry by entry when git reports a conflict in it, which happens as soon as a plugin
 * saved from Admin → System sits next to a line upstream changed. Used by merge.sh:
 *
 *   merge-plugin-list.mjs <base.json> <fork.json> <upstream.json>   # prints the merged file
 *
 * What only one side changed wins. What both changed: this fork's removals stay removed, and of two versions the
 * newer one is kept, because the new Mailflare may need it. Any other setting (such as "entry") keeps the fork's value.
 */
import { readFileSync } from "node:fs";

const [base, fork, upstream] = process.argv.slice(2, 5).map((path) => JSON.parse(readFileSync(path, "utf8")));

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const numbers = (version) => String(version).split("-")[0].split(".").map(Number);
function newer(a, b) {
	const [left, right] = [numbers(a), numbers(b)];
	for (let index = 0; index < 3; index += 1) {
		if ((left[index] ?? 0) !== (right[index] ?? 0)) return (left[index] ?? 0) > (right[index] ?? 0) ? a : b;
	}
	return a;
}

function merge(before = {}, ours = {}, theirs = {}, both = (mine) => mine) {
	const merged = {};
	for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
		let value;
		if (same(ours[key], before[key])) value = theirs[key];
		else if (same(theirs[key], before[key]) || ours[key] === undefined || theirs[key] === undefined) value = ours[key];
		else value = both(ours[key], theirs[key]);
		if (value !== undefined) merged[key] = value;
	}
	return merged;
}

const merged = merge(base, fork, upstream);
merged.plugins = merge(base.plugins, fork.plugins, upstream.plugins, newer);
process.stdout.write(`${JSON.stringify(merged, null, "\t")}\n`);
