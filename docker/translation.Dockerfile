FROM nvidia/cuda:12.8.0-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        build-essential \
        python3 \
        python3-dev \
        python3-pip \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN python3 -m pip install --no-cache-dir --upgrade pip \
    && python3 -m pip install --no-cache-dir \
        torch \
        --index-url https://download.pytorch.org/whl/cu128

COPY requirements-translation.txt /tmp/requirements-translation.txt

RUN python3 -m pip install --no-cache-dir \
    -r /tmp/requirements-translation.txt

ENV PYTHONPATH=/app
