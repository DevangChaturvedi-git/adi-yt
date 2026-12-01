package in.adi.hallhome;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** the Live TV app's guide changed "My channels": keep Home's row the same */
public class ChanSync extends BroadcastReceiver {
    static volatile boolean dirty;
    @Override public void onReceive(Context c, Intent i) {
        String l = i.getStringExtra("list"); if (l == null || !l.startsWith("[")) return;
        c.getSharedPreferences("hall", Context.MODE_PRIVATE).edit().putString("chans", l).apply(); dirty = true;
    }
}
