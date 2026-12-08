FROM python:3.13-alpine3.24@sha256:9ef1a599f863231c3d91e941389bfdc4a2d6070557243d54df1a4e57015b960e
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --require-hashes --only-binary=:all: -r requirements.txt
COPY bootstrap.py server.py validate.py fuel_sync.py receipts.py stations.py ./
COPY static ./static
CMD ["python3","-I","-B","-u","/app/bootstrap.py"]
