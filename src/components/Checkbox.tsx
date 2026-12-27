import type { ComponentProps } from "react";
import { LuCheck } from "react-icons/lu";

export function Checkbox({
  className = "",
  ...props
}: Omit<ComponentProps<"input">, "type">) {
  return (
    <span className="relative inline-grid size-[18px] shrink-0 place-items-center">
      <input
        className={`peer size-full cursor-pointer appearance-none rounded-[5px] border border-[#4a4545] bg-white/4 transition-[background-color,border-color] duration-150 enabled:hover:border-maroon-line enabled:hover:bg-maroon/25 checked:border-maroon-line checked:bg-maroon enabled:checked:hover:bg-maroon-hover enabled:active:bg-maroon-pressed disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
        type="checkbox"
        {...props}
      />
      <LuCheck
        aria-hidden="true"
        className="pointer-events-none absolute scale-50 text-white opacity-0 transition-[opacity,scale] duration-150 peer-checked:scale-100 peer-checked:opacity-100"
        size={13}
        strokeWidth={3.5}
      />
    </span>
  );
}
