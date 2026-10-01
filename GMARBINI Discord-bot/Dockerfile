FROM python:3.11-slim

# Railway / Koyeb / container umum. Render pakai render.yaml (Nixpacks).
WORKDIR /app

# Layer dependency di-cache supaya build ulang cepat.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Railway/Render memberi port lewat env $PORT (default 8080).
ENV PORT=8080
ENV PYTHONUNBUFFERED=1
ENV BRIDGE_TUNNEL=none

EXPOSE 8080

CMD ["python", "bridge_server.py"]