FROM python:3.12-slim

# Install FFmpeg for video processing
RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg wget && \
    rm -rf /var/lib/apt/lists/*

# Shared 'uploads' group (gid 2000) — matches the app container's gid so
# writes on shared volumes (slide_content, members, profile) stay
# mutually readable/writable even though the two services run as different
# users. The entrypoint sets setgid + umask so files created here inherit
# the uploads group and stay group-writable.
RUN groupadd --system --gid 2000 uploads

WORKDIR /app

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY . .

# Create directories for uploads/downloads (these are ppt-service-only,
# not shared with the app). Shared upload dirs get their perms fixed by
# the entrypoint at container start since named-volume contents survive
# across image rebuilds.
#
# uploads/audio is mounted from the shared audio_uploads named volume
# (see docker-compose.yml). The mount-point must pre-exist in the image
# or Docker fails to create it on container start with "read-only file
# system" when laying the bind-mount on the overlay rootfs. Added
# 2026-06-23 after the Meeting Audio feature deploy left ppt-service
# stuck on the prior image for 3 days.
RUN mkdir -p static/uploads static/downloads data uploads/audio

# Entrypoint self-heals shared upload dirs and sets umask for group-writable writes.
COPY docker-entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

EXPOSE 5051

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:5051/ || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["python", "app.py"]
