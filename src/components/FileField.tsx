"use client";

import { useCallback, useState } from "react";
import { LuImageUp, LuX } from "react-icons/lu";
import { toast } from "@/lib/toast";

const imageTypes = ["image/jpeg", "image/png", "image/webp"];

function fileSize(bytes: number) {
  return bytes < 1048576
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;
}

export function FileField({
  label,
  file,
  currentUrl,
  required = false,
  disabled = false,
  onChange,
}: {
  label: string;
  file: File | null;
  currentUrl?: string;
  required?: boolean;
  disabled?: boolean;
  onChange: (file: File | null) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const showPhoto = useCallback(
    (box: HTMLSpanElement | null) => {
      if (!box) return;
      const url = file ? URL.createObjectURL(file) : (currentUrl ?? "");
      box.style.backgroundImage = `url("${url}")`;
      return () => {
        if (file) URL.revokeObjectURL(url);
      };
    },
    [file, currentUrl],
  );
  const filled = Boolean(file || currentUrl);

  function choose(chosen?: File) {
    setDragging(false);
    if (!chosen) return;
    if (imageTypes.includes(chosen.type)) onChange(chosen);
    else
      toast.error("That file can’t be used", {
        description: "Choose a JPG, JPEG or PNG photo.",
      });
  }

  return (
    <span
      className={`group/file relative flex w-full min-w-0 items-center rounded-lg border transition-[background-color,border-color] duration-150 has-focus-visible:border-maroon-line has-focus-visible:outline-3 has-focus-visible:outline-maroon-line/25 has-enabled:hover:border-maroon-line has-enabled:hover:bg-maroon/15 has-enabled:active:bg-maroon/25 has-disabled:opacity-50 ${dragging ? "border-maroon-line bg-maroon/25" : "border-[#4a4545] bg-white/[0.02]"} ${filled ? "gap-4 p-3" : "flex-col gap-1 border-dashed px-4 py-6 text-center"}`}
    >
      <input
        accept={imageTypes.join()}
        aria-label={label}
        className="absolute inset-0 z-1 size-full cursor-pointer text-[0] opacity-0 disabled:cursor-not-allowed"
        disabled={disabled}
        onChange={(event) => {
          choose(event.target.files?.[0]);
          event.target.value = "";
        }}
        onDragEnter={() => setDragging(true)}
        onDragLeave={() => setDragging(false)}
        onDrop={() => setDragging(false)}
        required={required && !filled}
        type="file"
      />
      {filled ? (
        <>
          <span
            aria-hidden="true"
            className="size-16 shrink-0 rounded-md border border-white/10 bg-black bg-cover bg-center"
            ref={showPhoto}
          />
          <span className="grid min-w-0 flex-1 gap-0.5 text-left">
            <span className="truncate text-[14px] text-white">
              {file ? file.name : "Current photo"}
            </span>
            <span className="text-[12px] text-ash">
              {file && `${fileSize(file.size)} · `}
              Press to change
            </span>
          </span>
          {file && !disabled && (
            <button
              aria-label={`Remove ${label}`}
              className="relative z-2 grid size-9 shrink-0 place-items-center rounded-md text-ash hover:bg-[#3a1820] hover:text-rose active:bg-[#1d0a0f]"
              onClick={() => onChange(null)}
              type="button"
            >
              <LuX aria-hidden="true" size={17} />
            </button>
          )}
        </>
      ) : (
        <>
          <span className="mb-2 grid size-11 place-items-center rounded-full border border-maroon-line/50 bg-maroon/25 text-maroon-text transition-transform duration-150 group-hover/file:-translate-y-0.5">
            <LuImageUp aria-hidden="true" size={20} />
          </span>
          <span className="text-[14px] text-white">
            {dragging ? (
              "Drop it here"
            ) : (
              <>
                <span className="text-maroon-text">Choose a photo</span>
                <span className="pointer-coarse:hidden"> or drag it here</span>
              </>
            )}
          </span>
          <span className="text-[12px] text-ash">JPG, JPEG or PNG</span>
        </>
      )}
    </span>
  );
}
