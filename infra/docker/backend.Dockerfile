# One image holds all three processes; choose with `command`.
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ ./cmd/...
RUN mkdir -p /out/data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/api /out/worker /out/scheduler /usr/local/bin/
COPY --from=build --chown=nonroot:nonroot /out/data /data
CMD ["/usr/local/bin/api"]
