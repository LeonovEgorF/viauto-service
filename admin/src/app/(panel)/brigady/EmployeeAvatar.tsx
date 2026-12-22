'use client';

import { useEffect, useState } from 'react';
import styles from './brigady.module.css';

export type AvatarSize = 'xs' | 'row' | 'sm' | 'md' | 'xl';
export type AvatarTone = 'master' | 'admin' | 'owner' | 'super';

interface EmployeeAvatarProps {
  firstName: string;
  lastName: string | null;
  avatarUrl: string | null;
  tone: AvatarTone;
  size?: AvatarSize;
  alt?: string;
}

function makeInitials(first: string, last: string | null): string {
  const f = first.trim().charAt(0).toUpperCase();
  const l = (last ?? '').trim().charAt(0).toUpperCase();
  return f + l || '?';
}

export function EmployeeAvatar({
  firstName,
  lastName,
  avatarUrl,
  tone,
  size = 'sm',
  alt,
}: EmployeeAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  const cls =
    size === 'xl'
      ? styles.avatarXl
      : size === 'md'
        ? styles.avatar
        : size === 'row'
          ? styles.avatarRow
          : size === 'xs'
            ? styles.avatarXs
            : styles.avatarSm;

  const showImg = Boolean(avatarUrl && !failed);
  const label = alt ?? [firstName, lastName].filter(Boolean).join(' ');

  return (
    <span
      className={cls}
      data-tone={tone}
      data-has-photo={showImg ? 'true' : undefined}
      aria-hidden={showImg ? undefined : true}
    >
      {showImg ? (
        <img
          src={avatarUrl!}
          alt={label}
          className={styles.avatarImg}
          onError={() => setFailed(true)}
        />
      ) : (
        makeInitials(firstName, lastName)
      )}
    </span>
  );
}
