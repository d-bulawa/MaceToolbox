# Mace Games backend. Python because the PlayStation library comes from psnawp-api (Python only) and the
# pipeline was proven in Home Assistant in Python. The code is mounted read-only from the repo
# (./games-api -> /app), so a code change needs no rebuild; only the packages live in the image.
# Dependencies in the image also end the old HA problem that every HA Core update wiped pip packages.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && rm /tmp/requirements.txt
WORKDIR /app
CMD ["python3", "server.py"]
