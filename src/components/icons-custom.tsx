type Icon = {
	size?: number;
	className?: string;
};

export function DotsThreeVerticalCustom({ size = 21, className }: Icon) {
	return (
		<svg viewBox="0 0 256 256" height={size} width={size} fill="currentColor" className={className}>
			<path
				d="M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128ZM128,72a12,12,0,1,0-12-12A12,12,0,0,0,128,72Zm0,112a12,12,0,1,0,12,12A12,12,0,0,0,128,184Z"
				stroke="currentColor"
				strokeWidth="8"
			/>
		</svg>
	);
}

export function DotsNineIconCustom({ size = 21, className }: Icon) {
	return (
		<svg viewBox="0 0 256 256" height={size} width={size} fill="currentColor" className={className}>
			<path
				d="M76,60A16,16,0,1,1,60,44,16,16,0,0,1,76,60Zm52-16a16,16,0,1,0,16,16A16,16,0,0,0,128,44Zm68,32a16,16,0,1,0-16-16A16,16,0,0,0,196,76ZM60,112a16,16,0,1,0,16,16A16,16,0,0,0,60,112Zm68,0a16,16,0,1,0,16,16A16,16,0,0,0,128,112Zm68,0a16,16,0,1,0,16,16A16,16,0,0,0,196,112ZM60,180a16,16,0,1,0,16,16A16,16,0,0,0,60,180Zm68,0a16,16,0,1,0,16,16A16,16,0,0,0,128,180Zm68,0a16,16,0,1,0,16,16A16,16,0,0,0,196,180Z"
				stroke="currentColor"
				strokeWidth="8"
			/>
		</svg>
	);
}

export function CellMerge({ size = 21, className = "" }) {
	return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height={size} width={size} className={className} fill="currentColor">
		<path d="M5 10H3V4h8v2H5zm14 8h-6v2h8v-6h-2zM5 18v-4H3v6h8v-2zM21 4h-8v2h6v4h2zM8 13v2l3-3l-3-3v2H3v2zm8-2V9l-3 3l3 3v-2h5v-2z" />
	</svg>
}