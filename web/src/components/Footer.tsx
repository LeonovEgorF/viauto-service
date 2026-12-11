import Link from 'next/link';
import { CONTACTS } from '@/data/contacts';
import { bindStyles } from '@/lib/cx';
import { Icon, LogoMark } from './Icon';
import styles from './Footer.module.css';

const cls = bindStyles(styles);

export function Footer() {
  return (
    <footer className={cls('footer')}>
      <div className={`wrap ${cls('ft')}`}>
        <div className={cls('brand')}>
          <Link className={cls('logo')} href="/">
            <LogoMark className={cls('logo-mark')} />
            ВиАвто
          </Link>
          <p className={cls('legal')}>
            {CONTACTS.legalName}
            <br />
            Шиномонтаж и хранение шин у ТЦ МОМО, Минск
          </p>
        </div>
        <div>
          <h4>Разделы</h4>
          <ul>
            <li>
              <Link href="/#prices">Цены</Link>
            </li>
            <li>
              <Link href="/#services">Услуги</Link>
            </li>
            <li>
              <Link href="/hranenie-shin">Хранение шин</Link>
            </li>
            <li>
              <Link href="/#reviews">Отзывы</Link>
            </li>
          </ul>
        </div>
        <div>
          <h4>Клиентам</h4>
          <ul>
            <li>
              <Link href="/yurlicam">Для юрлиц</Link>
            </li>
            <li>
              <Link href="/cabinet">Мои записи</Link>
            </li>
            <li>
              <Link href="/#contacts">Контакты</Link>
            </li>
          </ul>
        </div>
        <div className={cls('rs')}>
          <div className={cls('resched')}>
            Уже записаны?
            <Link href="/cabinet">
              Перенести или отменить
              <Icon name="arr" className={cls('i')} />
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
