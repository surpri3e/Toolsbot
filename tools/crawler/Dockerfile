FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1
RUN pip install --no-cache-dir telethon==1.36.0
WORKDIR /app
COPY tools/crawler/menu_crawl.py tools/crawler/crawl.py ./
CMD ["python", "crawl.py"]
