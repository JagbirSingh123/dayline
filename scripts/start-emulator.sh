#!/usr/bin/env bash
# Starts a headless Android 14 emulator on a GitHub runner.
set -u; mkdir -p out
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules >/dev/null; sudo udevadm control --reload-rules; sudo udevadm trigger --name-match=kvm
S=$ANDROID_HOME/cmdline-tools/latest/bin; IMG="system-images;android-34;google_apis;x86_64"
yes | $S/sdkmanager --install "$IMG" emulator platform-tools >/dev/null
mkdir -p "$ANDROID_AVD_HOME"; echo no | $S/avdmanager create avd -n t -k "$IMG" -d pixel_7 --force
nohup $ANDROID_HOME/emulator/emulator -avd t -no-window -gpu swiftshader_indirect -noaudio -no-boot-anim -no-snapshot -memory 4096 > out/emulator.txt 2>&1 &
