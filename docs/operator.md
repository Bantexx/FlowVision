# Работа с экземпляром FlowVision

## Установка и обновление

1. Выберите проверенный образ по digest и задайте его в `FLOWVISION_IMAGE`. Для локального образа используйте `flowvision:local`.
2. Настройте `FLOWVISION_MIGRATION_CONNECTION` с правами изменения схемы и `FLOWVISION_APP_CONNECTION` с рабочими правами. Локальный пример использует одного пользователя. На сервере приложение использует отдельную роль с `CONNECT`, `USAGE` для схемы, `SELECT` для модели и версий, `INSERT/UPDATE/DELETE` для таблиц черновика и `INSERT` для публикаций.
3. Перед обновлением остановите запись, сделайте резервную копию и проверьте её восстановление на отдельной БД. При смене версии обновите digest в конфигурации.
4. Выполните `docker compose up -d --force-recreate migrate app`. Контейнер приложения запускается после успешного завершения миграции. Проверьте `docker compose logs migrate app`, `/health/ready`, прямую ссылку на существующую карту и открытие опубликованной версии.
5. Подключите корпоративный HTTPS-прокси к loopback-порту. Ограничьте доступ на прокси и в сети согласно правилам площадки. В приложении первого релиза нет прикладной авторизации.

Миграции EF Core находятся в образе и доступны через команду `--migrate`. В журнал API при запуске выводится версия. Ответы о предметных ошибках содержат идентификатор запроса.

## Проверка привязок к GitHub

Для фоновых проверок задайте в окружении приложения `Actuality__GitHub__Repositories__0=owner/repository`. Добавляйте записи с последовательными индексами для других репозиториев. При использовании Compose передайте эти параметры в `environment` сервиса `app` через файл переопределения. Для закрытых репозиториев передайте токен только для чтения содержимого разрешённых репозиториев через `Actuality__GitHub__Token`. Приложение проверяет только перечисленные репозитории. При пустом списке доступны ручные привязки и замечания.

Фоновая задача ищет просроченные проверки раз в минуту, повторно проверяя конкретную редакцию привязки примерно через час. Для каждой попытки она сначала разрешает ветку в коммит, а затем проверяет путь на этом коммите. Результаты хранятся отдельно от модели и не повышают её ревизию. [Ветки GitHub](https://docs.github.com/en/rest/branches/branches#get-a-branch) · [Содержимое репозитория GitHub](https://docs.github.com/en/rest/repos/contents#get-repository-content)

## Копирование и контрольное восстановление

При локальном PostgreSQL сначала создайте архив в контейнере и скопируйте его наружу. Такой способ копирует бинарный архив без преобразования потоком PowerShell.

```sh
docker compose exec -T db pg_dump -U flowvision -Fc -f /tmp/flowvision.dump flowvision
docker compose cp db:/tmp/flowvision.dump ./flowvision.dump
```

Храните архив вне хоста БД. В изолированной тестовой среде создайте пустую БД и восстановите копию.

```sh
docker compose cp ./flowvision.dump db:/tmp/flowvision.dump
docker compose exec -T db createdb -U flowvision flowvision_restore
docker compose exec -T db pg_restore --exit-on-error -U flowvision -d flowvision_restore /tmp/flowvision.dump
```

Запустите отдельный экземпляр с подключением к восстановленной БД, откройте известную карту и её опубликованную версию. При сбое обновления вернитесь к предыдущему образу только после проверки совместимости схемы. При несовместимости примените согласованную миграцию или восстановите проверенную копию с учётом принятых после неё записей.

## Сборка из готовых артефактов

Если Docker Hub недоступен, а ASP.NET 10 уже загружен в Docker, соберите SPA и API на хосте. Передайте результаты финальному этапу Dockerfile через именованные контексты.

```powershell
npm --prefix web run build
dotnet publish src/FlowVision.WebApi -c Release -o .flowvision-release/ready/publish -p:Version=0.1.0 -p:UseAppHost=false
New-Item -Force -ItemType Directory .flowvision-release/ready/publish/wwwroot
Copy-Item -Recurse -Force web/dist/* .flowvision-release/ready/publish/wwwroot/
docker build --build-context published=./.flowvision-release/ready --build-context web=./web/dist -t flowvision:local .
```
