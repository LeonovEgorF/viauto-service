'use client';

import { useState } from 'react';
import { FieldTitle } from './FieldHint';
import styles from './admin.module.css';

const POST_CHOICES = [1, 2, 3, 4, 5, 6];
const SLOT_CHOICES = [15, 20, 30, 40, 45, 60, 90];

function postWord(n: number): string {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return 'пост';
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return 'поста';
  return 'постов';
}

export function PostsField({ value }: { value: string }) {
  const parsed = Number(value);
  const initial = Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
  const [posts, setPosts] = useState(initial);
  const choices = POST_CHOICES.includes(posts) ? POST_CHOICES : [...POST_CHOICES, posts].sort((a, b) => a - b);

  return (
    <div className={styles.setField}>
      <FieldTitle required hint="Сколько машин можно принять одновременно.">
        Число постов
      </FieldTitle>
      <div className={styles.pickRow} role="group" aria-label="Число постов">
        {choices.map((n) => (
          <button
            key={n}
            type="button"
            className={n === posts ? styles.postCardOn : styles.postCard}
            aria-pressed={n === posts}
            onClick={() => setPosts(n)}
          >
            <b>{n}</b>
            <span>{postWord(n)}</span>
          </button>
        ))}
      </div>
      <input type="hidden" name="posts_count" value={String(posts)} />
    </div>
  );
}

export function SlotField({ value, hint }: { value: string; hint?: string }) {
  const parsed = Number(value);
  const initial = Number.isInteger(parsed) && parsed > 0 ? parsed : 30;
  const [minutes, setMinutes] = useState(initial);
  const choices = SLOT_CHOICES.includes(minutes)
    ? SLOT_CHOICES
    : [...SLOT_CHOICES, minutes].sort((a, b) => a - b);

  return (
    <div className={styles.setField}>
      <FieldTitle hint="Шаг записи в календаре.">Длительность слота</FieldTitle>
      <select
        className={styles.select}
        name="slot_minutes"
        value={minutes}
        onChange={(e) => setMinutes(Number(e.target.value))}
      >
        {choices.map((n) => (
          <option key={n} value={n}>
            {n} мин
          </option>
        ))}
      </select>
      {hint && <span className={styles.setHint}>{hint}</span>}
    </div>
  );
}
