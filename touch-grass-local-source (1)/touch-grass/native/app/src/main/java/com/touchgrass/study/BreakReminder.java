package com.touchgrass.study;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

public final class BreakReminder extends BroadcastReceiver {
    static final String OPEN_BREAK = "com.touchgrass.study.OPEN_BREAK";
    private static final String ALARM = "com.touchgrass.study.TIMER_COMPLETE";
    private static final int NOTIFICATION_ID = 41;
    private static final String CHANNEL = "study_breaks";

    static SharedPreferences settings(Context context) {
        return context.getSharedPreferences("study_reminders", Context.MODE_PRIVATE);
    }

    private static PendingIntent pendingAlarm(Context context) {
        return PendingIntent.getBroadcast(context, NOTIFICATION_ID,
                new Intent(context, BreakReminder.class).setAction(ALARM),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context context, String id, long deadline) {
        SharedPreferences prefs = settings(context);
        prefs.edit().putString("id", id).putLong("deadline", deadline).putBoolean("delivered", false).apply();
        setAlarm(context, deadline);
    }

    static void cancel(Context context, String id) {
        SharedPreferences prefs = settings(context);
        if (!id.equals(prefs.getString("id", ""))) return;
        prefs.edit().remove("id").remove("deadline").remove("delivered").apply();
        context.getSystemService(AlarmManager.class).cancel(pendingAlarm(context));
        context.getSystemService(NotificationManager.class).cancel(NOTIFICATION_ID);
    }

    private static void setAlarm(Context context, long deadline) {
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        try {
            if (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, deadline, pendingAlarm(context));
                return;
            }
        } catch (SecurityException ignored) {}
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, deadline, pendingAlarm(context));
    }

    @Override public void onReceive(Context context, Intent intent) {
        SharedPreferences prefs = settings(context);
        long deadline = prefs.getLong("deadline", 0);
        if (deadline == 0 || prefs.getBoolean("delivered", false)) return;
        if (System.currentTimeMillis() < deadline) {
            setAlarm(context, deadline);
            return;
        }
        prefs.edit().putBoolean("delivered", true).apply();
        if (MainActivity.isVisible()) return;
        if (Build.VERSION.SDK_INT >= 33 &&
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(new NotificationChannel(
                CHANNEL, "Study break reminders", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(context, NOTIFICATION_ID,
                new Intent(context, MainActivity.class).setAction(OPEN_BREAK)
                        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_reminder)
                .setContentTitle("Time to step outside")
                .setContentText("Your study session is complete. Take a short nature photo break.")
                .setContentIntent(open).setAutoCancel(true).build();
        notifications.notify(NOTIFICATION_ID, notification);
    }
}
