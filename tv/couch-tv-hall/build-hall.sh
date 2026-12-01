#!/bin/bash
# hall@tv: builds couch-tv with the hall additions; the page loads from http://192.168.1.90/adi/hall/tv/
D=/opt/homestack/apps/couch-tv-hall
docker run --rm --platform linux/amd64 -v $D:/repo -v cleanyourtv-gradle:/gradle -w /repo/tv-home/android -e ANDROID_USER_HOME=/gradle/.android -e GRADLE_USER_HOME=/gradle -e JAVA_TOOL_OPTIONS=-Djava.net.preferIPv4Stack=true \
  cleanyourtv-android-build sh ./gradlew --no-daemon --console=plain assembleRelease -PbridgeUrls=http://192.168.1.90/adi/hall -PupdateRepo= > $D/build.log 2>&1
r=$?; [ $r = 0 ] && cp $D/tv-home/android/app/build/outputs/apk/release/app-release.apk /opt/homestack/hall-tv/apk/couch-tv-hall.apk && echo BUILD-OK >> $D/build.log || echo BUILD-FAIL >> $D/build.log
