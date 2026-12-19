ИНСТРУКЦИЯ ПО ОБНОВЛЕНИЮ (zakon-vyplaty-rf):

1. Распакуйте архив.
2. Загрузите файл index.html в корень репозитория ranminrf/zakon-vyplaty-rf (с заменой).
3. Создайте папку data (если её нет) и загрузите в неё файл data/news.json.
   - Вкладка «Лента сайта» автоматически читает ./data/news.json.
   - Чтобы автопостер scripts/news_autopilot.mjs сам пополнял ленту сайта, в конце его работы достаточно сохранять последние 20 постов в data/news.json (поля: date, category, title, summary, url).
