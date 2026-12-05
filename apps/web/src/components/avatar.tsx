"use client";

import { useState } from "react";

export type AvatarRole = "learner" | "tutor" | "operator";
export type AvatarSize = "sm" | "md" | "lg" | "xl";

export interface AvatarProps {
  name?: string | null;
  role?: AvatarRole;
  size?: AvatarSize;
  src?: string | null;
  className?: string;
  ariaLabel?: string;
}

function getInitials(name?: string | null): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

function isBrokenExternalPlaceholder(src?: string | null): boolean {
  if (!src) return true;
  return src.includes("lh3.googleusercontent.com");
}

/**
 * 외부 이미지 URL 의존성 없이 이름/닉네임 이니셜과 역할별 고대비 톤으로 렌더링하는 공용 아바타.
 * 깨진 Google 아바타 URL(lh3.googleusercontent.com)이나 로드 실패 시 자동으로 이니셜 아바타로 폴백한다.
 */
export function Avatar({
  name,
  role = "learner",
  size = "md",
  src,
  className = "",
  ariaLabel,
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const initials = getInitials(name);
  const label = ariaLabel ?? (name ? `${name} 프로필 아바타` : "사용자 프로필 아바타");
  const showImage = Boolean(src) && !isBrokenExternalPlaceholder(src) && !imgFailed;

  return (
    <span
      role="img"
      aria-label={label}
      className={`cmt-avatar cmt-avatar--${size} cmt-avatar--${role} ${className}`.trim()}
    >
      {showImage ? (
        <img
          src={src ?? undefined}
          alt={label}
          onError={() => setImgFailed(true)}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
