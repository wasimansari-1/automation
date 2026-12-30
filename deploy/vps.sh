#!/bin/bash
# Mac par chalayein:
#   bash deploy/vps.sh dekho root@VPS_IP                          Sirf dekhta hai: jagah, RAM, kaunsa port bhara hai. Kuch install nahi hota (bas ek SSH chaabi judti hai).
#   bash deploy/vps.sh full root@VPS_IP office.aapkadomain.com    Poora office VPS par. Mac band ho to bhi chalta hai. Meta QR yahan nahi (wo Mac ke Chrome se banta hai).
#        aakhir mein "awaz" likhein to computer wali awaz bhi, "plan" likhein to Claude Code bhi lagta hai. Bina inke sabse kam jagah.
#   bash deploy/vps.sh mac  root@VPS_IP office.aapkadomain.com    Office Mac par hi chalta hai, VPS sirf internet ka darwaza. QR, Claude, awaz sab waise hi.
#   bash deploy/vps.sh mac-band                                   Mac wala darwaza band
# Client ke liye alag password: .env.vps banayein (OFFICE_PASSWORD, CEO_NAME...). Wo ho to .env ki jagah wahi jati hai.
# Code badalne ke baad "full" dobara chalayein: VPS ka data aur .env waise hi rehte hain.
set -euo pipefail
cd "$(dirname "$0")/.."
MODE=${1:-} VPS=${2:-} DOMAIN=${3:-} OPT="${*:4}" LABEL=com.chimney.tunnel
PLIST=~/Library/LaunchAgents/$LABEL.plist
if [ "$MODE" = mac-band ]; then launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; rm -f "$PLIST"; echo 'Darwaza band.'; exit; fi
[[ $MODE =~ ^(mac|full|dekho)$ && $VPS =~ ^[A-Za-z0-9._-]+@[A-Za-z0-9.:-]+$ && ( $MODE = dekho || $DOMAIN =~ ^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$ ) && $OPT =~ ^(awaz|plan|\ )*$ ]] || { sed -n 2,9p "$0"; exit 1; }
ENVF=.env; [ "$MODE" = full ] && [ -f .env.vps ] && ENVF=.env.vps
PW=$(sed -n 's/^OFFICE_PASSWORD=//p' $ENVF 2>/dev/null || true)
[ "$MODE" = dekho ] || [ ${#PW} -ge 10 ] || { echo "$ENVF mein OFFICE_PASSWORD kam se kam 10 akshar ka hona chahiye"; exit 1; }

KEY=~/.ssh/chimney_office
[ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N '' -C chimney-office -f "$KEY"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new)
if ! "${SSH[@]}" -o BatchMode=yes "$VPS" true 2>/dev/null; then
  echo 'VPS ka password ek baar poocha jayega (likhte waqt dikhta nahi hai):'
  ssh-copy-id -i "$KEY.pub" -o StrictHostKeyChecking=accept-new "$VPS"
fi
if [ "$MODE" = dekho ]; then "${SSH[@]}" "$VPS" 'bash -s dekho' < deploy/server.sh; exit; fi
IP=$("${SSH[@]}" "$VPS" 'curl -4fs -m 8 https://api.ipify.org || hostname -I | cut -d" " -f1')
DNS=$(dig +short A "$DOMAIN" | tail -1)
if [ "$DNS" != "$IP" ]; then
  echo "Domain abhi nahi juda: $DOMAIN ka A record $IP par karein (abhi: ${DNS:-kuch nahi})."
  [ "$MODE" = full ] || exit 1
  echo 'Tab tak office VPS par laga kar band rakha jayega. Record judne ke baad yahi command dobara chalayein.'; OPT="$OPT bina-domain"
fi

if [ "$MODE" = full ]; then
  npm run build
  "${SSH[@]}" "$VPS" 'if [ -d /opt/office ] && [ -n "$(ls -A /opt/office)" ] && ! grep -qs "\"chimney-ai-office\"" /opt/office/package.json; then echo "/opt/office mein kisi aur ka kaam hai, ruk gaya"; exit 1; fi; command -v rsync >/dev/null || (apt-get update -q && apt-get install -yq rsync); mkdir -p /opt/office'
  # Sirf chalane layak cheezein jati hain. data, .env aur chaabiyan Mac par hi rehti hain.
  rsync -az --delete --exclude /node_modules --exclude /node --exclude /data --exclude /voices --exclude /voices.tmp --exclude '.env*' --exclude /web --exclude /test --exclude .DS_Store -e "${SSH[*]}" ./ "$VPS:/opt/office/"
  { grep -v -E '^(NODE_ENV|DATA_DIR|PORT|CLAUDE_BIN|CLAUDE_PLAN_ON_SERVER|CLAUDE_MAX_AWAKE|VOICE_CACHE_MB)=' $ENVF; printf 'VOICE_CACHE_MB=40\nCLAUDE_MAX_AWAKE=1\n'; [[ $OPT == *plan* ]] && echo CLAUDE_PLAN_ON_SERVER=1 || true; } | "${SSH[@]}" "$VPS" 'umask 077; cat > /opt/office/.env.new'
fi
"${SSH[@]}" "$VPS" "cat > /root/office-server.sh && bash /root/office-server.sh '$DOMAIN' $MODE $OPT" < deploy/server.sh

if [ "$MODE" = mac ]; then
  cat > "$PLIST" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>$LABEL</string><key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer>
<key>ProgramArguments</key><array><string>/usr/bin/ssh</string><string>-NT</string><string>-i</string><string>$KEY</string><string>-o</string><string>IdentitiesOnly=yes</string><string>-o</string><string>BatchMode=yes</string><string>-o</string><string>ExitOnForwardFailure=yes</string><string>-o</string><string>ServerAliveInterval=20</string><string>-o</string><string>ServerAliveCountMax=3</string><string>-R</string><string>127.0.0.1:4100:127.0.0.1:4100</string><string>$VPS</string></array>
<key>StandardErrorPath</key><string>$HOME/Library/Logs/chimney-tunnel.log</string></dict></plist>
P
  plutil -lint -s "$PLIST"; launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; sleep 1; launchctl bootstrap "gui/$(id -u)" "$PLIST"
fi
for _ in $(seq 30); do curl -fs -m 5 "https://$DOMAIN/api/health" >/dev/null 2>&1 && OK=1 && break; sleep 2; done
[ "${OK:-}" ] || { echo "https://$DOMAIN abhi nahi khula. 2 minute baad browser mein kholein; na khule to VPS company ke firewall mein port 80 aur 443 kholein."; exit 1; }
echo; echo "Taiyaar: https://$DOMAIN"
[ "$MODE" = mac ] && echo 'Mac chalu aur internet se juda rehna chahiye.'
if [ "$MODE" = full ]; then cat <<T

Ab https://$DOMAIN > Setup mein Claude ki API key aur CRM login jodein.
"plan" ke saath lagaya ho to API key ki jagah Claude login:
   ssh -t -i $KEY $VPS "sudo -u office -H env HOME=/opt/office/data/home /opt/office/data/home/.local/bin/claude"
   /login, link browser mein kholein, code wapas paste karein, /exit. Phir Setup > "Mere Claude plan se jodein".
Dhyan: Mac par bhi yahi business chal raha ho to Mac wala office band karein, warna roz ke kaam do baar honge:  launchctl bootout gui/$(id -u)/com.chimney.office
T
fi
