FROM node:24-bookworm-slim AS web
WORKDIR /source/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS published
ARG VERSION=0.1.0
WORKDIR /source
COPY Directory.Build.props ./
COPY src/ ./src/
RUN dotnet publish src/FlowVision.WebApi -c Release -o /publish -p:Version=$VERSION
COPY --from=web /source/web/dist /publish/wwwroot

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=published /publish .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "FlowVision.WebApi.dll"]

