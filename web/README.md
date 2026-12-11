# ВиАвто-Сервис: клиентский сайт (Блок 1, кликабельный прототип)

Next.js 15 (App Router) + TypeScript + CSS Modules. Без Tailwind. Данные пока на моках и в `localStorage`, база появится на этапе Supabase.

## Страницы

| Путь             | Что там                                                                                |
| ---------------- | -------------------------------------------------------------------------------------- |
| `/`              | Главная: калькулятор, акции, услуги, цены, FAQ, отзывы, как добраться                  |
| `/zapis`         | Онлайн-запись: слоты, контакты, подтверждение, `.ics`, перенос (`?reschedule=VA-1234`) |
| `/cabinet`       | Личный кабинет без пароля (демо-код `1234`)                                            |
| `/hranenie-shin` | Хранение шин: тарифы, расчёт, заявка                                                   |
| `/pravka-diskov` | Правка литых и раскатка стальных дисков                                                |
| `/yurlicam`      | Юрлица: КП, безнал, автопарки                                                          |

## Запуск

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # проверка типов, ESLint и production-сборка
npm run start -- -p 3010
```

Нужен Node.js 18.18 или новее.

## Деплой на Vercel за 2 минуты

1. Залейте проект в GitHub (корнем репозитория может быть папка `web/`).
2. На [vercel.com/new](https://vercel.com/new) выберите репозиторий. Если `web/` лежит внутри репозитория, в поле **Root Directory** укажите `web`.
3. Остальное Vercel определит сам (Framework: Next.js, команда `npm run build`). Переменные окружения пока не нужны.
4. Нажмите **Deploy**. Через минуту сайт будет на `*.vercel.app`, домен `viauto.by` можно привязать в Settings → Domains.

`output: 'export'` не используется: нужны SSR и серверные API-роуты на следующих этапах.

## Где что лежит

- `src/data/` конфиг и моки: `contacts.ts` (название, телефон, адрес), `pricing.ts` (матрица цен, допы, промокоды, `calculateEstimate`), `slots.ts`, `services.ts`, `mockUser.ts`.
- `src/lib/` `storage.ts` (обёртка над localStorage), `phone.ts`, `ics.ts`.
- `src/components/service/` общий шаблон SEO-страниц услуг.
- `src/styles/` токены и общие стили (`tokens.css`, `globals.css`, `ui.module.css`).
- `tools/` скрипты проверки на Playwright (`verify-home.cjs`, `verify-stage2.cjs`, `verify-stage3.cjs`).

## Цены

Все цены вне утверждённой строки «легковая R17 = 80 BYN» примерные и помечены сносками на сайте. Их нужно сверить с владельцем перед запуском.

Подробности и план блоков 2 и 3: `../TECH-SPEC.md`.
