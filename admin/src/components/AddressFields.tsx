'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BY_CITIES, addressError, composeAddress, parseAddress } from '@/lib/address';
import { shortCoord, yandexMapUrl } from '@/lib/geocode';
import { FieldTitle } from './FieldHint';
import styles from './admin.module.css';

const isKnownCity = (city: string) => BY_CITIES.includes(city as (typeof BY_CITIES)[number]);

function isValidCoordPair(lat: string, lng: string): boolean {
  const la = Number(lat.trim().replace(',', '.'));
  const lo = Number(lng.trim().replace(',', '.'));
  if (!lat.trim() || !lng.trim()) return false;
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return false;
  return la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
}

export function AddressFields({
  value,
  latitude,
  longitude,
  initialManual,
  required,
  hideTitle,
}: {
  value: string;
  latitude: string;
  longitude: string;
  initialManual?: boolean;
  required?: boolean;
  hideTitle?: boolean;
}) {
  const parsed = useMemo(() => parseAddress(value), [value]);
  const [city, setCity] = useState(parsed.city);
  const [street, setStreet] = useState(parsed.street);
  const [house, setHouse] = useState(parsed.house);
  const [building, setBuilding] = useState(parsed.building);
  const [landmark, setLandmark] = useState(parsed.landmark);
  const [customCity, setCustomCity] = useState(!isKnownCity(parsed.city));
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const [touched, setTouched] = useState(false);

  const [lat, setLat] = useState(latitude);
  const [lng, setLng] = useState(longitude);
  const [manualOpen, setManualOpen] = useState(Boolean(initialManual));
  const [coordsEdited, setCoordsEdited] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoNote, setGeoNote] = useState<string | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const landmarkId = useId();
  const latId = useId();
  const lngId = useId();

  const parts = { city, street, house, building, landmark };
  const error = touched ? addressError(parts) : null;
  const stored = composeAddress(parts);
  const hasCoords = isValidCoordPair(lat, lng);

  useEffect(() => {
    const q = street.replace(/^(ул\.?|улица|пр-т|проспект)\s*/i, '').trim();
    if (q.length < 2 || !city.trim()) {
      setItems([]);
      return;
    }
    const t = window.setTimeout(() => {
      const u = new URL('/api/address-suggest', window.location.origin);
      u.searchParams.set('city', city);
      u.searchParams.set('q', q);
      fetch(u)
        .then((r) => r.json())
        .then((data: { items?: string[] }) => {
          setItems(data.items ?? []);
          setActive(0);
        })
        .catch(() => setItems([]));
    }, 280);
    return () => window.clearTimeout(t);
  }, [city, street]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  function pick(next: string) {
    setStreet(next);
    setItems([]);
    setOpen(false);
  }

  async function detectCoords() {
    setGeoError(null);
    setGeoNote(null);
    const problem = addressError(parts);
    if (problem) {
      setTouched(true);
      setGeoError(problem);
      return;
    }
    setGeoBusy(true);
    try {
      const u = new URL('/api/geocode', window.location.origin);
      u.searchParams.set('city', city.trim());
      u.searchParams.set('street', street.trim());
      u.searchParams.set('house', house.trim());
      if (building.trim()) u.searchParams.set('building', building.trim());
      const res = await fetch(u);
      const data = (await res.json()) as { lat?: string; lng?: string; error?: string };
      if (!res.ok || !data.lat || !data.lng) {
        setGeoError(
          data.error ??
            'Не удалось найти адрес на карте. Проверьте написание или укажите координаты вручную.',
        );
        setManualOpen(true);
        return;
      }
      setLat(data.lat);
      setLng(data.lng);
      setCoordsEdited(false);
      setGeoNote('Координаты обновлены по адресу.');
    } catch {
      setGeoError('Не удалось связаться с сервисом карт. Можно указать координаты вручную.');
      setManualOpen(true);
    } finally {
      setGeoBusy(false);
    }
  }

  return (
    <div className={`${styles.setField} ${styles.setSpan}`}>
      {!hideTitle && (
        <FieldTitle
          required={required}
          hint="Куда едет клиент. Город выберите из списка, улицу начните вводить и возьмите из подсказок."
        >
          Адрес сервиса
        </FieldTitle>
      )}
      <div className={styles.addrGrid}>
        <label className={`${styles.setSub} ${styles.addrCity}`}>
          <span>Город</span>
          {customCity ? (
            <input
              className={styles.input}
              value={city}
              autoComplete="address-level2"
              onChange={(e) => setCity(e.target.value)}
              onBlur={() => setTouched(true)}
            />
          ) : (
            <select
              className={styles.select}
              value={isKnownCity(city) ? city : 'Минск'}
              onChange={(e) => {
                if (e.target.value === '__custom') {
                  setCustomCity(true);
                  setCity('');
                } else {
                  setCity(e.target.value);
                }
              }}
            >
              {BY_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="__custom">Другой город</option>
            </select>
          )}
        </label>

        <div className={`${styles.setSub} ${styles.addrStreet}`} ref={box}>
          <span>Улица</span>
          <div className={styles.suggestWrap}>
            <input
              className={styles.input}
              value={street}
              role="combobox"
              aria-label="Улица"
              aria-expanded={open && items.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              autoComplete="off"
              placeholder="Начните вводить улицу"
              onFocus={() => setOpen(true)}
              onBlur={() => setTouched(true)}
              onChange={(e) => {
                setStreet(e.target.value);
                setItems([]);
                setOpen(true);
              }}
              onKeyDown={(e) => {
                if (!open || items.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((i) => (i + 1) % items.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((i) => (i - 1 + items.length) % items.length);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  pick(items[active]);
                } else if (e.key === 'Escape') {
                  setOpen(false);
                }
              }}
            />
            {open && items.length > 0 && (
              <ul className={styles.suggestList} id={listId} role="listbox">
                {items.map((item, i) => (
                  <li key={item}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === active}
                      className={i === active ? styles.suggestOn : styles.suggestItem}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(item)}
                    >
                      {item}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <label className={styles.setSub}>
          <span>Дом</span>
          <input
            className={styles.input}
            value={house}
            autoComplete="off"
            placeholder="26"
            onChange={(e) => setHouse(e.target.value)}
            onBlur={() => setTouched(true)}
          />
        </label>

        <label className={styles.setSub}>
          <span>Корпус</span>
          <input
            className={styles.input}
            value={building}
            autoComplete="off"
            placeholder="к12"
            onChange={(e) => setBuilding(e.target.value)}
          />
        </label>
      </div>

      <div className={styles.setSub}>
        <FieldTitle
          htmlFor={landmarkId}
          hint="Как найти въезд, если одного адреса мало. Например: у ТЦ МОМО, парковка справа."
        >
          Ориентир для клиента
        </FieldTitle>
        <input
          id={landmarkId}
          className={styles.input}
          value={landmark}
          autoComplete="off"
          placeholder="у ТЦ МОМО, въезд с парковки"
          onChange={(e) => setLandmark(e.target.value)}
        />
      </div>

      <div className={styles.geoBar}>
        <div className={styles.geoInfo}>
          {hasCoords ? (
            <>
              <span className={styles.geoStatus}>
                Точка на карте: {shortCoord(lat)}, {shortCoord(lng)}
              </span>
              <a
                className={styles.geoLink}
                href={yandexMapUrl(lat, lng)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Проверить на карте
              </a>
            </>
          ) : (
            <span className={styles.geoStatus}>
              Точка на карте определится по адресу при сохранении.
            </span>
          )}
        </div>
        <div className={styles.geoBtns}>
          <button
            type="button"
            className={styles.geoBtn}
            onClick={detectCoords}
            disabled={geoBusy}
          >
            {geoBusy ? 'Ищем…' : 'Определить по адресу'}
          </button>
          <button
            type="button"
            className={styles.geoBtnGhost}
            aria-expanded={manualOpen}
            onClick={() => setManualOpen((v) => !v)}
          >
            {manualOpen ? 'Скрыть координаты' : 'Уточнить вручную'}
          </button>
        </div>
      </div>

      {geoError && <span className={styles.fieldError}>{geoError}</span>}
      {geoNote && !geoError && <span className={styles.setHint}>{geoNote}</span>}

      {manualOpen ? (
        <div className={styles.geoManual}>
          <div className={styles.setPairCompact}>
            <div className={styles.setField}>
              <FieldTitle htmlFor={latId} hint="Координата сервиса на карте." required>
                Широта
              </FieldTitle>
              <input
                id={latId}
                className={styles.input}
                name="latitude"
                value={lat}
                inputMode="decimal"
                autoComplete="off"
                placeholder="53.8616"
                onChange={(e) => {
                  setLat(e.target.value);
                  setCoordsEdited(true);
                  setGeoNote(null);
                }}
              />
            </div>
            <div className={styles.setField}>
              <FieldTitle htmlFor={lngId} hint="Координата сервиса на карте." required>
                Долгота
              </FieldTitle>
              <input
                id={lngId}
                className={styles.input}
                name="longitude"
                value={lng}
                inputMode="decimal"
                autoComplete="off"
                placeholder="27.6745"
                onChange={(e) => {
                  setLng(e.target.value);
                  setCoordsEdited(true);
                  setGeoNote(null);
                }}
              />
            </div>
          </div>
          <span className={styles.setHint}>
            Координаты нужны для отметки мастера на смене (радиус 1 км от шинки) и кнопки маршрута
            на сайте.
          </span>
        </div>
      ) : (
        <>
          <input type="hidden" name="latitude" value={lat} />
          <input type="hidden" name="longitude" value={lng} />
        </>
      )}

      <input type="hidden" name="coords_manual" value={coordsEdited ? '1' : '0'} />
      <input type="hidden" name="address" value={stored} />
      {error && <span className={styles.fieldError}>{error}</span>}
    </div>
  );
}
