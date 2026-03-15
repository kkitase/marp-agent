# Cloud Run 向け Python Docker イメージ
FROM python:3.13-slim-bookworm

WORKDIR /app

# Node.js、Chromium、日本語フォントをインストール（Marp CLI 用）
RUN apt-get update && apt-get install -y --no-install-recommends \
    nodejs \
    npm \
    chromium \
    fonts-noto-cjk \
    && rm -rf /var/lib/apt/lists/* \
    && fc-cache -fv

# Marp CLI をインストール
RUN npm install -g @marp-team/marp-cli

# Puppeteer の Chromium パス設定
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

# Python 依存関係をインストール
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# アプリケーションコードをコピー
COPY agent.py config.py ./
COPY *.css ./

# サブモジュールをコピー
COPY tools/ ./tools/
COPY exports/ ./exports/
COPY sharing/ ./sharing/
COPY session/ ./session/

# Cloud Run のポート
EXPOSE 8080

# FastAPI サーバー起動
CMD ["uvicorn", "agent:app", "--host", "0.0.0.0", "--port", "8080"]
