import type { ReactNode } from "react";

export const adminButton = "inline-flex min-h-9 items-center justify-center rounded-md border border-[#eb0028] bg-[#eb0028] px-3.5 text-sm font-medium text-white transition hover:bg-[#c90023] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400";
export const adminSecondaryButton = "inline-flex min-h-9 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 px-3.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50";
export const adminInput = "min-h-9 w-full rounded-md border border-zinc-700 bg-[#0c0c0c] px-3 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-rose-700 focus:ring-1 focus:ring-rose-700";
export const adminSelect = `${adminInput} pr-8`;
export const adminTextarea = "w-full rounded-md border border-zinc-700 bg-[#0c0c0c] p-3 font-mono text-xs leading-5 text-zinc-100 outline-none focus:border-rose-700 focus:ring-1 focus:ring-rose-700";
export const adminLabel = "grid gap-1.5 text-xs font-medium text-zinc-400";
export const adminCard = "rounded-md border border-zinc-800 bg-[#151515] p-4 sm:p-5";
export const adminTable = "w-full border-collapse text-left text-sm";
export const adminTh = "sticky top-0 border-b border-zinc-800 bg-[#151515] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500";
export const adminTd = "border-b border-zinc-800/80 px-3 py-2.5 align-middle text-zinc-300";

export function AdminPageTitle({ title, action }: { title: string; action?: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500">TEDxMEC workspace</p><h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100">{title}</h1></div>{action}</div>;
}

export function AdminCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`${adminCard} ${className}`}>{children}</section>;
}
