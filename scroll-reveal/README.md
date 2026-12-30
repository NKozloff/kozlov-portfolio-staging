# Scroll Reveal — вертикальное появление контента

Переиспользуемый механизм появления логических групп контента при вертикальном скролле. Сейчас подключён только к микрокейсу «−43% кликов при создании задач» в Core Tracker.

## Файлы

| Файл | Назначение |
|---|---|
| `scroll-reveal/scroll-reveal.css` | Централизованные параметры анимации и состояния Fade In + Slide Up |
| `scroll-reveal/scroll-reveal.js` | IntersectionObserver-рантайм, учёт sticky-меню, однократное появление |
| `scroll-reveal/README.md` | Руководство и правила подключения |

## Параметры анимации

Все визуальные параметры заданы CSS-токенами в `scroll-reveal.css`:

| Токен | Значение | Назначение |
|---|---|---|
| `--scroll-reveal-offset` | `12px` | Начальный сдвиг вниз (`translateY(12px)`) |
| `--scroll-reveal-duration` | `500ms` | Длительность анимации |
| `--scroll-reveal-easing` | `cubic-bezier(0.22, 1, 0.36, 1)` | Easing |
| `--scroll-reveal-delay` | `500ms` | Задержка запуска анимации для каждой группы отдельно от момента срабатывания IntersectionObserver |

Начальное состояние: `opacity: 0; transform: translateY(12px)`.  
Конечное состояние: `opacity: 1; transform: translateY(0)`.  
Задержка `500ms` отсчитывается для каждой группы контента независимо с момента срабатывания `IntersectionObserver`.
Дополнительные эффекты (blur, scale) не используются.

## Подключение

```html
<link rel="stylesheet" href="scroll-reveal/scroll-reveal.css" />
<script src="scroll-reveal/scroll-reveal.js" defer></script>
```

Корневому контейнеру области прокрутки/панели добавьте `data-scroll-reveal-root`, а логическим группам контента — `data-scroll-reveal-group`:

```html
<div class="case-tabs__panel" data-scroll-reveal-root>
  <div class="case-block" data-scroll-reveal-group>...</div>
</div>
```

Группируйте контент по смыслу: заголовок с вводным параграфом, заголовок подраздела с первым параграфом, связанные параграфы, таблица целиком, серый контейнер схемы/изображения целиком, метрика с описанием. Не размечайте отдельные ячейки таблиц, узлы схем и коннекторы и не анимируйте весь смысловой блок целиком.

## Поведение

- `IntersectionObserver` запускает появление при входе группы в видимую область; верхняя граница viewport учитывает фактическую высоту `.case-tabs__nav` (sticky-меню).
- Группа появляется один раз (`is-revealed`) и больше не скрывается при обратном скролле.
- Уже видимые при открытии таба группы запускаются без дополнительного скролла.
- При переключении на уже просмотренный таб класс `is-revealed` сохраняется, повторной анимации нет.
- При быстром скролле пройденные выше viewport группы также помечаются просмотренными, чтобы контент не оставался скрытым при возврате.
- Скрытое состояние включается только после добавления `data-scroll-reveal-ready` из JS: без JavaScript контент остаётся видимым.
- При `prefers-reduced-motion: reduce` анимация и задержка отключаются, контент показывается сразу (CSS и JS).
- Анимируются только `opacity` и `transform`, layout и позиция скролла не меняются.

## Поведенческие параметры JS

В `scroll-reveal.js` централизованы:

- `rootSelector` — `[data-scroll-reveal-root]`;
- `groupSelector` — `[data-scroll-reveal-group]`;
- `stickyNavSelector` — `.case-tabs__nav`;
- `threshold` — `0.1` (доля видимой высоты группы для срабатывания);
- `navUpdateDelay` — `120ms` (обновление rootMargin после изменения высоты sticky-меню).

## JS API

| Метод | Описание |
|---|---|
| `window.ScrollReveal.init(scope = document)` | Инициализировать все корни внутри `scope` (также выполняется автоматически) |

Повторный вызов `init` для уже инициализированного корня безопасен.
