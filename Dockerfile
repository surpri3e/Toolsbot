FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY bot.py .
RUN mkdir -p /app/data
EXPOSE 10000
CMD ["sh", "-c", "uvicorn bot:app --host 0.0.0.0 --port ${PORT:-10000}"]
