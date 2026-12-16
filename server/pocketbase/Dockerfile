FROM alpine:3.19

ARG PB_VERSION=0.43.1
# Since Oct 2026 PocketBase is released ONLY on its author's own site; the GitHub repo is archived
# and no longer maintained. Do not switch back to github.com/pocketbase/pocketbase/releases.
# Release list: https://ganigeorgiev.com/pocketbase/pocketbase/releases
ARG PB_DOWNLOAD=https://ganigeorgiev.com/meta/pocketbase/pocketbase/download
# Set by BuildKit (amd64, arm64…); amd64 for the legacy builder.
ARG TARGETARCH=amd64

RUN apk add --no-cache \
    unzip \
    ca-certificates \
    wget

WORKDIR /pb

# Download + verify the published SHA-256 before unpacking.
RUN zip="pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" \
    && wget -q -O "$zip" "${PB_DOWNLOAD}/v${PB_VERSION}/${zip}" \
    && wget -q -O checksums.txt "${PB_DOWNLOAD}/v${PB_VERSION}/checksums.txt" \
    && grep " ${zip}\$" checksums.txt | sha256sum -c - \
    && unzip "$zip" \
    && rm "$zip" checksums.txt \
    && chmod +x /pb/pocketbase

# Baked in so the image also runs without volumes (docker-compose mounts them over these).
COPY pb_migrations /pb/pb_migrations
COPY pb_hooks /pb/pb_hooks

EXPOSE 8090

# --automigrate=false: the schema is owned by pb_migrations/ in git. Otherwise a schema edit in the
# dashboard would write a migration file into the directory docker-compose mounts from the repo.
CMD ["/pb/pocketbase", "serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--migrationsDir=/pb/pb_migrations", "--hooksDir=/pb/pb_hooks", "--automigrate=false"]
