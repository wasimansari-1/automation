#!/bin/bash
# VPS ke andar chalta hai (vps.sh ise khud bhejta hai). root, Ubuntu 22.04 / 24.04 ya Debian 12+.
#   server.sh dekho                         sirf dekhta hai, kuch nahi badalta
#   server.sh <domain> full|mac [awaz] [plan]
# VPS par doosre project ho sakte hain, isliye: system ka Node, unki nginx/Caddy file, swap aur firewall ko haath nahi lagata.
# Office ki apni cheezein: /opt/office, user "office", service "office", aur nginx ya Caddy mein ek alag file.
set -euo pipefail
APP=/opt/office NODE_V=v24.24.0
say() { printf '\n== %s\n' "$*"; }
on_port() { ss -Hltnp "sport = :$1" 2>/dev/null | grep -oE '"[^"]+"' | tr -d '"' | sort -u | tr '\n' ' ' | sed 's/ $//'; }
# 80/443 par kaun baitha hai: khaali | nginx | caddy | koi aur
door() {
  local a; a=$(printf '%s %s' "$(on_port 80)" "$(on_port 443)" | tr ' ' '\n' | sed '/^$/d' | sort -u | tr '\n' ' ' | sed 's/ $//')
  case "$a" in
    '') [ -z "$(ss -Hltn 'sport = :80 or sport = :443')" ] && echo khaali || echo 'anjaan program' ;;
    nginx) if systemctl is-active -q nginx && [ -d /etc/nginx ]; then echo nginx; else echo 'nginx (panel ya container wala)'; fi ;;
    caddy) if systemctl is-active -q caddy && [ -f /etc/caddy/Caddyfile ]; then echo caddy; else echo 'caddy (container wala)'; fi ;;
    *) echo "$a" ;;
  esac
}

if [ "$1" = dekho ]; then
  say 'System'; . /etc/os-release; echo "$PRETTY_NAME, $(uname -m), $(nproc) CPU"
  say 'Jagah aur RAM'; df -h / | tail -1 | awk '{print "Disk: kul "$2", bhara "$3", khaali "$4}'; free -h | awk '/Mem/{print "RAM: kul "$2", khaali "$7}'
  say 'Internet ka darwaza (80/443)'; door
  say 'Port 4100'; [ -z "$(ss -Hltn 'sport = :4100')" ] && echo khaali || echo "bhara: $(on_port 4100) (office doosra khaali port le lega)"
  say 'Office pehle se'; [ -e "$APP" ] && du -sh "$APP" || echo nahi
  exit
fi

DOMAIN=$1 MODE=$2 OPT=" ${*:3} "
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l   # l: apt kisi doosre project ki service restart na kare
[ "$(id -u)" = 0 ] || { echo 'root se chalayein'; exit 1; }
command -v apt-get >/dev/null || { echo 'Ubuntu ya Debian chahiye'; exit 1; }
DOOR=$(door)
# Sab jaanch pehle, badlav baad mein
case "$DOOR" in khaali|nginx|caddy) ;; *)
  echo "Port 80/443 par \"$DOOR\" chal raha hai. Aapke projects na bigdein isliye kuch nahi badla. Ye line Claude ko bhejein."; exit 1 ;;
esac
PORT=4100
if [ "$MODE" = full ]; then
  PORT=$(sed -n 's/^PORT=//p' "$APP/.env" 2>/dev/null | tail -1 || true)
  if [ -z "$PORT" ]; then for PORT in $(seq 4100 4130); do [ -z "$(ss -Hltn "sport = :$PORT")" ] && break; done; fi
elif [ -n "$(on_port 4100)" ] && [ "$(on_port 4100)" != sshd ]; then echo 'Port 4100 kisi aur project ke paas hai. Kuch nahi badla.'; exit 1; fi

say 'Zaroori chhote software'
need=(); pk=(curl ca-certificates xz-utils); [[ $OPT == *' awaz '* ]] && pk+=(bzip2)
for p in "${pk[@]}"; do dpkg -s "$p" >/dev/null 2>&1 || need+=("$p"); done
[ ${#need[@]} = 0 ] || { apt-get update -q && apt-get install -yq --no-install-recommends "${need[@]}"; }

if [ "$MODE" = full ]; then
  id office >/dev/null 2>&1 || useradd --system --home "$APP/data/home" --shell /bin/bash office
  mkdir -p "$APP/data/home" "$APP/node"; cd "$APP"
  if [ "$("$APP/node/bin/node" -v 2>/dev/null || true)" != "$NODE_V" ]; then
    say 'Office ka apna Node (system wala waisa hi rehta hai)'
    case "$(uname -m)" in x86_64) A=x64 ;; aarch64) A=arm64 ;; *) echo 'Ye CPU nahi chalega'; exit 1 ;; esac
    T=$(mktemp -d); F=node-$NODE_V-linux-$A.tar.xz
    curl -fsSL --retry 3 -o "$T/$F" "https://nodejs.org/dist/$NODE_V/$F"; curl -fsSL --retry 3 -o "$T/sums" "https://nodejs.org/dist/$NODE_V/SHASUMS256.txt"
    (cd "$T" && grep " $F\$" sums | sha256sum -c -)
    rm -rf "$APP/node"; mkdir "$APP/node"
    tar xJf "$T/$F" -C "$APP/node" --strip-components=1 --exclude='*/include' --exclude='*/share' --exclude='*/CHANGELOG.md'
    rm -rf "$T"
  fi
  export PATH="$APP/node/bin:$PATH"
  if [ -f .env.new ]; then if [ -f .env ]; then rm .env.new; else mv .env.new .env; fi; fi   # purani .env kabhi nahi badalti
  grep -q '^PORT=' .env || printf '\nPORT=%s\n' "$PORT" >> .env
  say 'Office'
  omit=(--omit=dev); [[ $OPT == *' awaz '* || -f voices/ready ]] || omit+=(--omit=optional)
  npm ci "${omit[@]}" --no-audit --no-fund --cache /tmp/office-npm && rm -rf /tmp/office-npm
  if [[ $OPT == *' awaz '* && ! -f voices/ready ]]; then S=small; [ "$(awk '/MemTotal/{print int($2/1e6)}' /proc/meminfo)" -ge 6 ] && S=; node scripts/get-voices.js $S || echo 'Awaz ka model nahi aaya. Office browser ki awaz se chalega.'; fi
  chown -R root:office "$APP" && chmod -R g+rX,o-rwx "$APP" && chown -R office:office "$APP/data" && chmod 640 .env
  if [[ $OPT == *' plan '* && ! -x data/home/.local/bin/claude ]]; then
    say 'Claude Code'
    runuser -u office -- env HOME="$APP/data/home" bash -c 'cd ~ && curl -fsSL https://claude.ai/install.sh | bash' || echo 'Claude Code nahi laga: Setup mein API key se chalega.'
  fi
  cp deploy/office.service /etc/systemd/system/office.service
  systemctl daemon-reload && systemctl enable office && systemctl restart office
  for _ in $(seq 20); do curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null && UP=1 && break; sleep 1; done
  [ "${UP:-}" ] || { journalctl -u office -n 30 --no-pager; echo 'Office chalu nahi hua, upar wajah hai. Website ki setting nahi chhedi.'; exit 1; }
  if [[ $OPT == *' bina-domain '* ]]; then
    systemctl disable -q --now office
    say 'Office lag gaya aur chalkar dekh liya. Domain judne tak band rakha hai. nginx ko chhua nahi.'; du -sh "$APP"; exit
  fi
fi

say "HTTPS: $DOMAIN ($DOOR)"
if [ "$DOOR" = nginx ]; then
  # Naam "zz-": nginx files naam ke kram se padhta hai aur pehli wali "default" banti hai. Office hamesha aakhri, taaki aapki sites ka default na badle.
  L=/etc/nginx/sites-enabled/zz-office.conf; [ -d /etc/nginx/sites-enabled ] && grep -q 'sites-enabled' /etc/nginx/nginx.conf || L=/etc/nginx/conf.d/zz-office.conf
  if grep -RlsF -- "$DOMAIN" /etc/nginx/sites-enabled /etc/nginx/conf.d | grep -qv '/zz-office.conf$'; then echo "$DOMAIN pehle se kisi project mein laga hai. Office ke liye naya subdomain lein."; exit 1; fi
  nginx -t 2>/dev/null || { echo 'Aapki nginx setting mein pehle se galti hai (nginx -t). Usko chhede bina ruk gaya.'; exit 1; }
  W=$APP-acme C=/etc/letsencrypt/live/$DOMAIN; mkdir -p "$W"; chmod 755 "$W"
  site() { # $1 = ssl ho to 443 bhi
    echo "server { listen 80; server_name $DOMAIN; location /.well-known/acme-challenge/ { root $W; } location / { return 301 https://\$host\$request_uri; } }"
    [ -z "${1:-}" ] || cat <<N
server {
    listen 443 ssl;
    server_name $DOMAIN;
    ssl_certificate $C/fullchain.pem;
    ssl_certificate_key $C/privkey.pem;
    client_max_body_size 2m;
    gzip on; gzip_proxied any; gzip_comp_level 6; gzip_min_length 1024;
    gzip_types application/javascript text/javascript text/css application/json model/gltf-binary;   # live baatcheet (stream) isme nahi, warna rukti
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header Connection "";
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
N
  }
  put() { # galat ho to turant pehle jaisa
    local old=''; [ -f "$L" ] && old=$(cat "$L"); site "$1" > "$L"
    if ! nginx -t 2>/dev/null; then nginx -t || true; if [ -n "$old" ]; then printf '%s\n' "$old" > "$L"; else rm -f "$L"; fi; echo 'nginx ne office ki file nahi maani, wapas pehle jaisa. Baaki sab waisa hi hai.'; exit 1; fi
    systemctl reload nginx
  }
  if [ ! -f "$C/fullchain.pem" ]; then
    put ''
    command -v certbot >/dev/null || apt-get install -yq --no-install-recommends certbot
    # certonly: certbot kisi bhi nginx file ko nahi badalta
    certbot certonly --webroot -w "$W" -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --deploy-hook 'systemctl reload nginx'
  fi
  put ssl
else
  if [ "$DOOR" = khaali ] && ! command -v caddy >/dev/null; then
    apt-get install -yq --no-install-recommends gnupg
    curl -1fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
    chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -q && apt-get install -yq caddy
    cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.purani; : > /etc/caddy/Caddyfile   # abhi laga, sirf namoona page tha
    if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then ufw allow 80/tcp; ufw allow 443/tcp; fi
  fi
  mkdir -p /etc/caddy/sites; cp /etc/caddy/Caddyfile /tmp/office-Caddyfile
  printf '%s {\n\tencode zstd gzip\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMAIN" "$PORT" > /etc/caddy/sites/office.caddy
  grep -q 'sites/\*.caddy' /etc/caddy/Caddyfile || printf '\nimport sites/*.caddy\n' >> /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null || { cp /tmp/office-Caddyfile /etc/caddy/Caddyfile; rm -f /etc/caddy/sites/office.caddy; echo 'Caddy ne setting nahi maani, wapas pehle jaisi kar di.'; exit 1; }
  systemctl enable -q caddy; systemctl reload caddy || systemctl restart caddy
fi
if [ "$MODE" = full ]; then say "Office chal raha hai (port $PORT). Jagah:"; du -sh "$APP"; fi
