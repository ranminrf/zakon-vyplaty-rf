КАК НАСТРОИТЬ ОДИН РАЗ И БОЛЬШЕ НЕ ВВОДИТЬ КЛЮЧ:

1. Распакуйте архив zakon-vyplaty-rf-auto.zip.
2. Загрузите все файлы в корень вашего репозитория ranminrf/zakon-vyplaty-rf:
   - index.html
   - config.js
   - .gitignore
   - .github/workflows/deploy-pages.yml
3. Откройте в репозитории вкладку Settings -> Pages:
   - В разделе "Build and deployment" выберите Source: "GitHub Actions" (вместо "Deploy from a branch").
4. Убедитесь, что в Settings -> Secrets and variables -> Actions есть секрет с именем GROQ_API_KEY (он у вас уже есть для автопостера).
5. Перейдите во вкладку Actions -> выберите "Deploy GitHub Pages with Groq Key" -> нажмите "Run workflow".

После этого сайт сам возьмёт ваш секретный ключ GROQ_API_KEY при сборке.
Никаких ручных вводов в браузере, и в самом коде репозитория ключ не светится!
