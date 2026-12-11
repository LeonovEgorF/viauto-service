import { CONTACTS } from '@/data/contacts';
import { REVIEWS } from '@/data/services';
import { Icon, Star } from '@/components/Icon';
import { bindStyles } from '@/lib/cx';
import styles from '../page.module.css';

const cls = bindStyles(styles);

function Stars() {
  return (
    <div className={cls('stars')} aria-label="5 из 5">
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} />
      ))}
    </div>
  );
}

export function Reviews() {
  return (
    <section className={cls('section')} id="reviews" aria-labelledby="reviews-h">
      <div className={cls('sec-h')}>
        <span className={cls('n')}>07</span>
        <h2 id="reviews-h">Отзывы с Яндекса</h2>
        <a
          className={cls('more')}
          href={CONTACTS.yandexReviews}
          target="_blank"
          rel="noopener noreferrer"
        >
          Все отзывы на Яндекс Картах
          <Icon name="arr" className={cls('i')} />
        </a>
      </div>
      <div className={cls('rev')}>
        <div className={cls('rate')}>
          <div className={cls('v')}>{CONTACTS.rating.toFixed(1)}</div>
          <Stars />
          <p>{CONTACTS.reviewCount} отзывов на Яндекс Картах</p>
          <a href={CONTACTS.yandexReviews} target="_blank" rel="noopener noreferrer">
            Открыть на картах
            <Icon name="arr" className={cls('i')} />
          </a>
        </div>
        {REVIEWS.map((r) => (
          <article key={r.name} className={cls('rc', r.desktopOnly && 'only-d')}>
            <div className={cls('who')}>
              <span className={cls('av')}>{r.initials}</span>
              <div>
                <div className={cls('nm')}>{r.name}</div>
                <div className={cls('dt')}>{r.date}</div>
              </div>
            </div>
            <Stars />
            <p>{r.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
