#!/bin/sh
# 公開する APK の検査: 版・ウィジェット receiver が 7 つ・exported=true・アラーム権限 0・設定画面の文字列・署名
# 使い方: scripts/verify-apk.sh <apk> [build-tools のパス]
APK="$1"; BT="${2:-/workspace/mediadl/tools/sdk/build-tools/36.0.0}"
[ -f "$APK" ] || { echo "APK がありません: $APK"; exit 2; }
fail=0
ok() { echo "OK   $1"; }
ng() { echo "FAIL $1"; fail=1; }
"$BT/aapt2" dump badging "$APK" | grep '^package' 
M=$("$BT/aapt2" dump xmltree --file AndroidManifest.xml "$APK")
n=$(echo "$M" | grep -c 'WidgetProvider" (Raw')
[ "$n" = 7 ] && ok "ウィジェット receiver 7 つ" || ng "ウィジェット receiver が $n 個"
p=$(echo "$M" | grep -c 'android.appwidget.provider')
[ "$p" = 7 ] && ok "android.appwidget.provider meta-data 7 つ" || ng "meta-data が $p 個"
u=$(echo "$M" | grep -c 'android.appwidget.action.APPWIDGET_UPDATE')
[ "$u" = 7 ] && ok "APPWIDGET_UPDATE intent-filter 7 つ" || ng "APPWIDGET_UPDATE が $u 個"
ex=$(echo "$M" | awk '/E: receiver/{r=1} r&&/WidgetProvider/{w=1} w&&/exported/{print; w=0; r=0}' | grep -c '=true')
[ "$ex" = 7 ] && ok "ウィジェット receiver は exported=true 7 つ" || ng "exported=true が $ex 個"
x=$("$BT/aapt2" dump resources "$APK" | grep -c 'xml/widget_.*_info$')
[ "$x" = 7 ] && ok "xml/widget_*_info 7 つ" || ng "widget_*_info が $x 個"
l=$("$BT/aapt2" dump resources "$APK" | grep -cE 'layout/widget_(single|matrix|row)$')
[ "$l" = 3 ] && ok "layout/widget_* 3 つ" || ng "layout が $l 個"
a=$("$BT/aapt2" dump permissions "$APK" | grep -ci alarm)
[ "$a" = 0 ] && ok "アラーム権限 0" || ng "アラーム権限が $a 個"
fs=$("$BT/aapt2" dump permissions "$APK" | grep -c FOREGROUND_SERVICE)
[ "$fs" = 0 ] && ok "FOREGROUND_SERVICE なし" || ng "FOREGROUND_SERVICE あり"
T=$(mktemp -d); unzip -q "$APK" 'assets/public/*' -d "$T"
for s in "ホーム画面ウィジェット" "ウィジェットは Android アプリ版" "診断：" "アプリを開く通知" "btn-widget-"; do
  grep -rqF "$s" "$T/assets/public" && ok "設定画面の文字列: $s" || ng "設定画面の文字列がありません: $s"
done
rm -rf "$T"
"$BT/apksigner" verify --print-certs "$APK" | grep 'SHA-1'
exit $fail
