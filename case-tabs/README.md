# CaseTabs — компонентная система вкладок кейса

Переиспользуемая горизонтальная навигация по статьям кейса. Все вкладки имеют равную ширину и высоту, состояния default / hover / selected, sticky-панель с непрозрачным фоном, переключение статей без перезагрузки и два состояния высоты: **Expanded** и **Collapsed**.

Текущий этап: компонент подключён только в `core-tracker/index.html` тестовой версии. Мобильная адаптация не реализована — на устройствах до 1023px страница показывает существующую заглушку.

## Файлы

| Файл | Назначение |
|---|---|
| `case-tabs/case-tabs.css` | CSS-токены `--ct-*`, стили TabList / Tab / TabPanel и состояния Expanded / Collapsed |
| `case-tabs/case-tabs.js` | ARIA-вкладки, клавиатура, переключение статей без изменения позиции прокрутки, sticky-состояние и переключение Expanded / Collapsed |
| `case-tabs/README.md` | Это руководство |

Подключение на странице кейса:

```html
<link rel="stylesheet" href="../styles.css" />
<link rel="stylesheet" href="../case-tabs/case-tabs.css" />
<script src="../case-tabs/case-tabs.js" defer></script>
```

JS не требует сборки и зависимостей. Разметка вкладок статическая; компонент оживляет её при загрузке.

## Компоненты

| Компонент | DOM / селектор | Назначение |
|---|---|---|
| **CaseTabs** | `.case-tabs[data-case-tabs]` | Корневой контейнер компонента и его токенов |
| **TabList** | `.case-tabs__nav` + `.case-tabs__list[role="tablist"]` | Sticky-панель и горизонтальная группа вкладок |
| **Tab** | `.case-tabs__tab[role="tab"]` | Вкладка с подписью `.case-tabs__label` |
| **TabPanel** | `.case-tabs__panel[role="tabpanel"]` | Статья кейса; одновременно видна только одна панель |

### Разметка

```html
<div class="case-tabs" data-case-tabs>
  <div class="case-tabs__nav">
    <div class="case-tabs__list" role="tablist" aria-label="Разделы кейса" aria-orientation="horizontal">
      <button class="case-tabs__tab" type="button" role="tab"
              id="case-tab-intro" aria-controls="case-panel-intro"
              aria-selected="true" tabindex="0">
        <span class="case-tabs__label">Вводная</span>
      </button>
      <button class="case-tabs__tab" type="button" role="tab"
              id="case-tab-clicks" aria-controls="case-panel-clicks"
              aria-selected="false" tabindex="-1">
        <span class="case-tabs__label">−43% кликов при создании задач</span>
      </button>
    </div>
  </div>
  <div class="case-tabs__panels">
    <div class="case-tabs__panel" id="case-panel-intro" role="tabpanel"
         aria-labelledby="case-tab-intro" tabindex="0">
      <!-- .case-section кейса -->
    </div>
    <div class="case-tabs__panel" id="case-panel-clicks" role="tabpanel"
         aria-labelledby="case-tab-clicks" tabindex="0" hidden>
      <!-- .case-section кейса -->
    </div>
  </div>
</div>
```

## Состояния высоты

### Expanded

- используется до перехода меню в sticky-состояние;
- заголовки отображаются полностью с переносом текста;
- все карточки одинаковой высоты (по самой высокой).

### Collapsed

- активируется, когда меню фиксируется при вертикальном скролле страницы;
- высота всех карточек равна одной строке текста с вертикальными отступами и рамкой;
- текст в одну строку, непомещающийся обрезается многоточием;
- ширина карточек, размер шрифта и горизонтальные отступы не меняются;
- активная вкладка сохраняет выделение.

Высота карточек и контейнера меняется плавно за `200ms` с `ease-in-out`. На время анимации нижний `margin` sticky-панели компенсирует разницу высот, поэтому панели кейса под меню не смещаются.

## Визуальные правила

- типографика P1: `--p1-font-family`, `--p1-font-size`, `--p1-font-weight`, `--p1-line-height`, `--p1-letter-spacing` (с fallback на шрифт сайта и `--text-size`, как в User Flow);
- padding вкладки `12px 16px`, radius `8px`, border `1px`, фон `transparent`;
- Expanded: полный текст с переносом; Collapsed: одна строка с многоточием; `text-align: left`;
- группа — одна горизонталь, `display: grid`, `grid-auto-columns: minmax(0, 1fr)`, gap `12px`, все вкладки занимают доступную ширину контейнера (симметричные боковые поля `12px`) и получают равную высоту;
- на странице кейса `.case-body` получает класс `case-body--case-tabs`: верхний padding тела кейса обнуляется, карточки табов отступают на `12px` от верхней, левой и правой границ карточки тела кейса, а расстояние от нижней границы меню до первого блока равно общему `gap` смысловых блоков `var(--case-gap-section, 120px)`;
- `.case-tabs` — flex-колонка с `gap: var(--case-gap-section, 120px)`, тем же токеном, что и отступы между смысловыми блоками кейса;
- default: текст `var(--muted)`, border `#DADADA`;
- hover: только цвет текста `#000000`;
- selected: текст и border `#000000`, фон `transparent`; селектор selected объявлен после hover и имеет приоритет;
- `.case-tabs__nav` — `position: sticky; top: 0`, `z-index: 100`, непрозрачный фон `--ct-surface` (по умолчанию `#ffffff`, совпадает с фоном `.case-body`).

## Токены

| Токен | Значение по умолчанию | Назначение |
|---|---|---|
| `--ct-font-family` | `var(--p1-font-family, "Arial Portfolio", Arial, sans-serif)` | Семейство P1 |
| `--ct-font-size` | `var(--p1-font-size, var(--text-size, 1rem))` | Размер P1 |
| `--ct-font-weight` | `var(--p1-font-weight, 400)` | Насыщенность P1 |
| `--ct-line-height` | `var(--p1-line-height, 1.4)` | Интерлиньяж P1 |
| `--ct-letter-spacing` | `var(--p1-letter-spacing, 0)` | Трекинг P1 |
| `--ct-color` | `var(--muted)` | Текст default |
| `--ct-color-active` | `#000000` | Текст hover / selected |
| `--ct-border` | `#dadada` | Border default / hover |
| `--ct-border-active` | `#000000` | Border selected |
| `--ct-tab-background` | `transparent` | Фон вкладки |
| `--ct-tab-radius` | `8px` | Скругление вкладки |
| `--ct-tab-padding-block` | `12px` | Вертикальный padding вкладки |
| `--ct-tab-padding-inline` | `16px` | Горизонтальный padding вкладки |
| `--ct-tab-gap` | `12px` | Gap между вкладками |
| `--ct-state-duration` | `200ms` | Длительность перехода Expanded / Collapsed |
| `--ct-state-easing` | `ease-in-out` | Кривая перехода Expanded / Collapsed |
| `--ct-surface` | `#ffffff` | Непрозрачный фон sticky-панели |
| `--ct-nav-z-index` | `100` | z-index sticky-панели (ниже `.core-close` и загрузчика) |
| `--ct-nav-padding-top` | `12px` | Верхний padding панели (отступ карточек от верхней границы тела кейса) |
| `--ct-nav-padding-bottom` | `0px` | Нижний padding панели; расстояние до первого блока задаёт общий `gap` |
| `--ct-nav-padding-inline` | `12px` | Симметричные левый и правый padding панели |

## Поведение и доступность

- одновременно видна только одна статья: у неактивных панелей `hidden`, у выбранной вкладки `aria-selected="true"`;
- клик по вкладке и клавиши `ArrowLeft` / `ArrowRight` / `Home` / `End` переключают содержимое тела кейса без перезагрузки и без изменения позиции прокрутки страницы;
- sticky-определение: пока меню не зафиксировано, состояние Expanded; после фиксации — Collapsed;
- наведение на **весь контейнер** `.case-tabs__nav` (включая промежутки между карточками и поля) одновременно раскрывает все карточки до Expanded; при выходе курсора за контейнер Collapsed возвращается, если меню sticky;
- при возвращении страницы к исходной позиции меню снова Expanded;
- клавиатурный фокус внутри меню (Tab, стрелки, Home / End) раскрывает карточки до Expanded; после ухода фокуса в sticky-состоянии возвращается Collapsed;
- на сенсорных устройствах касание меню раскрывает полные заголовки, касание вне меню возвращает Collapsed;
- roving tabindex: выбранная вкладка `tabindex="0"`, остальные `-1`; `Enter` и `Space` работают через нативную кнопку;
- `role="tablist"`, `role="tab"`, `role="tabpanel"`, `aria-controls`, `aria-labelledby`;
- при загрузке с хешем на раздел внутри другой статьи открывается соответствующая вкладка;
- ширина sticky-панели не меняется при переключении статей и смене Expanded / Collapsed;
- при `prefers-reduced-motion: reduce` переходы высоты отключены.
