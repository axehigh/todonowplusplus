package com.antigravity.todo;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        forwardSharedLink(intent);
    }

    /**
     * Capacitor's App plugin emits appUrlOpen for ACTION_VIEW intents. Convert
     * incoming "Share" (ACTION_SEND) text into that same event so the web layer
     * only needs one handler for shared links and deep links.
     */
    private void forwardSharedLink(Intent intent) {
        if (intent == null || getBridge() == null) return;
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return;

        String shared = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (shared == null || shared.trim().isEmpty()) return;

        Uri uri = Uri.parse("todonowplusplus://add?url=" + Uri.encode(shared.trim()));
        getBridge().onNewIntent(new Intent(Intent.ACTION_VIEW, uri));
    }
}
