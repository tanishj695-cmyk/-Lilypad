# Self-hosted Lavalink server for TitanBot.
# This wraps the official Lavalink v4 image and bakes in the
# application.yml config already committed in this same folder.
#
# Deploy this as its OWN Railway service with:
#   Root Directory: lavalink
# so the build context is this folder (application.yml sits alongside
# this Dockerfile, both relative to that root).

FROM ghcr.io/lavalink-devs/lavalink:4

COPY application.yml /opt/Lavalink/application.yml

EXPOSE 2333
