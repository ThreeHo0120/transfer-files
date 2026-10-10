package com.landisk.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

// Activity 与上传服务共享任务存储；同步写入确保文件选择器启动前已经落盘。
final class Tasks {
    static final String ACTION = "com.landisk.app.UPLOAD_CHANGED";
    static SharedPreferences preferences(Context context) { return context.getSharedPreferences("landisk", Context.MODE_PRIVATE); }
    static synchronized JSONArray read(Context context) {
        try { return new JSONArray(preferences(context).getString("tasks", "[]")); }
        catch (Exception error) { throw new IllegalStateException("任务数据读取失败，请保留数据并检查日志", error); }
    }
    static synchronized boolean write(Context context, JSONArray tasks) { return preferences(context).edit().putString("tasks", tasks.toString()).commit(); }
    static synchronized void append(Context context, JSONArray additions) {
        try {
            JSONArray current = read(context);
            for (int index=0;index<additions.length();index++) current.put(additions.getJSONObject(index));
            if (!write(context,current)) throw new IllegalStateException("任务保存失败，请检查手机空间");
        } catch (org.json.JSONException error) { throw new IllegalStateException("任务格式无效",error); }
    }
    static synchronized void update(Context context, String id, String status, int progress, String error) {
        try {
            JSONArray tasks = read(context);
            for (int index = 0; index < tasks.length(); index++) {
                JSONObject task = tasks.getJSONObject(index);
                if (id.equals(task.optString("id"))) { task.put("status", status); task.put("progress", progress); task.put("error", error); }
            }
            if (!write(context, tasks)) throw new IllegalStateException("任务状态保存失败，请检查手机空间");
        } catch (org.json.JSONException failure) { throw new IllegalStateException("任务状态格式无效", failure); }
    }
}
