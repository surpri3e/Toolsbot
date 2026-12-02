FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY ravenguard ./ravenguard
EXPOSE 10000
CMD ["python", "-m", "ravenguard.server"]
