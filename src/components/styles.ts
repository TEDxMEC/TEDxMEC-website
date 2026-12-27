export const primaryButton =
  "inline-flex min-h-11 items-center justify-center rounded-[3px] border border-tedx bg-[#b90020] px-[18px] py-[11px] font-bold text-white not-disabled:hover:bg-tedx not-disabled:active:bg-[#7d0016] disabled:opacity-50";

export const spaceForAvatar = "[body:has([data-account])_&]:pb-21";

export const pageContent =
  "mx-auto min-h-[calc(100vh-160px)] w-[min(100%,1080px)] pt-18 pb-[86px] max-[520px]:pt-[50px]";

export const page = `min-h-screen bg-page px-[clamp(20px,5vw,76px)] text-cream ${spaceForAvatar}`;

export const secondaryButton =
  "inline-flex min-h-11 items-center justify-center rounded-[3px] border border-[#4a4545] px-[18px] py-[11px] font-bold text-cream not-disabled:hover:bg-[#2a2222] not-disabled:active:bg-[#0b0909] disabled:opacity-50";

export const labelText = "grid gap-2 text-[14px] text-[#e4dfdf]";

export const inputLook =
  "min-h-11 w-full rounded-[3px] border border-[#4a4545] bg-[#0b0b0b] px-3 py-2.5";

export const input = `${inputLook} text-white read-only:text-ash`;

export const fileInput = `${inputLook} text-ash`;
