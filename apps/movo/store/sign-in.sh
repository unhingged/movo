#!/bin/zsh
# For whoever owns the Apple account, once: you sign in at Apple, and Expo's program makes the papers for the iPhone app and the Apple TV app.
# The password goes from this window to Apple, nobody else sees it. Nothing is built and nothing is uploaded here.
cd ${0:A:h}/.. || exit 1
export PATH=/opt/homebrew/bin:$HOME/.bun/bin:$PATH
print "\nFirst the iPhone app. Answer Y when you're asked to sign in at Apple.\n"
bun store/send.ts iphone --papers || exit 1
print "\nNow the Apple TV app. This time it remembers you.\n"
bun store/send.ts appletv --papers || exit 1
print "\nDone. You can close this window.\n"
