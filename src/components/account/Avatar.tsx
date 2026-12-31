import Image from "next/image";
import { useState } from "react";
import type { User } from "@supabase/supabase-js";

export function accountName(user: User) {
  return String(
    user.user_metadata.full_name ?? user.user_metadata.name ?? user.email ?? "",
  );
}

export function Avatar({ user, size }: { user: User; size: number }) {
  const [broken, setBroken] = useState(false);
  const photo = String(
    user.user_metadata.avatar_url ?? user.user_metadata.picture ?? "",
  );

  if (!photo.startsWith("https://") || broken)
    return accountName(user).slice(0, 1).toUpperCase();
  return (
    <Image
      alt=""
      className="size-full object-cover"
      height={size}
      onError={() => setBroken(true)}
      referrerPolicy="no-referrer"
      src={photo}
      unoptimized
      width={size}
    />
  );
}
