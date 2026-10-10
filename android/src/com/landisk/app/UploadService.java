package com.landisk.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.net.Uri;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

public class UploadService extends Service {
    private volatile boolean running=false;
    private final Object guard=new Object();
    private int latestStartId;
    private boolean recovered=false;
    @Override public IBinder onBind(Intent intent){return null;}
    private Notification notification(String message){return new Notification.Builder(this,"uploads").setSmallIcon(R.drawable.ic_notification).setContentTitle("方寸 · 文件上传").setContentText(message).setOngoing(true).build();}
    @Override public void onCreate(){
        super.onCreate();NotificationChannel channel=new NotificationChannel("uploads","文件上传",NotificationManager.IMPORTANCE_LOW);((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(channel);
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        startForeground(1,notification("准备上传"));
        synchronized(guard){latestStartId=startId;if(!running){running=true;new Thread(new Runnable(){@Override public void run(){drain();}},"landisk-upload").start();}}
        return START_NOT_STICKY;
    }
    private void broadcast(boolean completed){Intent changed=new Intent(Tasks.ACTION);changed.setPackage(getPackageName());changed.putExtra("complete",completed);sendBroadcast(changed);}
    private JSONObject nextTask(){JSONArray tasks=Tasks.read(this);for(int i=0;i<tasks.length();i++){JSONObject item=tasks.optJSONObject(i);if(item!=null&&"waiting".equals(item.optString("status")))return item;}return null;}
    private void storageFailure(Exception error){
        Log.e("LandiskApp","上传暂停：无法保存任务",error);
        Intent changed=new Intent(Tasks.ACTION);changed.setPackage(getPackageName());changed.putExtra("error","上传暂停："+error.getMessage()+"。请检查手机空间并先确认服务器文件。");sendBroadcast(changed);
        ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).notify(2,new Notification.Builder(this,"uploads").setSmallIcon(R.drawable.ic_notification).setContentTitle("方寸 · 上传暂停").setContentText("任务无法保存，请检查手机空间及服务器文件").setOngoing(false).build());
        synchronized(guard){running=false;stopForeground(STOP_FOREGROUND_REMOVE);stopSelfResult(latestStartId);}
    }
    private void drain(){
      try {
        // 进程重建时将结果不明的已开始任务标记为失败，不自动重传。
        if(!recovered){JSONArray previous=Tasks.read(this);for(int index=0;index<previous.length();index++){JSONObject item=previous.optJSONObject(index);if(item!=null&&"uploading".equals(item.optString("status")))Tasks.update(this,item.optString("id"),"failed",item.optInt("progress"),"上传进程中断，请先检查服务器文件，确认后重新选择上传。");}recovered=true;}
        while(true){JSONObject task=nextTask();
            if(task==null){synchronized(guard){if(nextTask()!=null)continue;running=false;if(stopSelfResult(latestStartId))stopForeground(STOP_FOREGROUND_REMOVE);return;}}
            String id=task.optString("id");Tasks.update(this,id,"uploading",0,"");broadcast(false);
            try{transfer(task);Tasks.update(this,id,"done",100,"");broadcast(true);}catch(IllegalStateException error){throw error;}catch(Exception error){Log.e("LandiskApp","上传失败",error);Tasks.update(this,id,"failed",task.optInt("progress"),"上传未确认成功："+error.getMessage()+"。请先检查服务器文件再重试。");broadcast(false);}
        }
      } catch(Exception error){storageFailure(error);}
    }
    private void transfer(JSONObject task)throws Exception{
        String server=task.getString("server"),boundary="Landisk-"+UUID.randomUUID();
        String endpoint="temp".equals(task.getString("region"))?"/api/upload/temp":"/api/upload/permanent?path="+URLEncoder.encode(task.optString("path"),"UTF-8");
        HttpURLConnection connection=(HttpURLConnection)new URL(server+endpoint).openConnection();connection.setConnectTimeout(15000);connection.setReadTimeout(120000);connection.setInstanceFollowRedirects(false);connection.setRequestMethod("POST");connection.setDoOutput(true);connection.setRequestProperty("X-Landisk","1");connection.setRequestProperty("Content-Type","multipart/form-data; boundary="+boundary);connection.setChunkedStreamingMode(65536);
        String name=task.getString("name").replace("\"","_").replace("\r","_").replace("\n","_");
        try{
            InputStream source=getContentResolver().openInputStream(Uri.parse(task.getString("uri")));if(source==null)throw new Exception("无法读取所选文件，请重新选择");
            try(InputStream input=source;OutputStream output=connection.getOutputStream()){
                output.write(("--"+boundary+"\r\nContent-Disposition: form-data; name=\"file\"; filename=\""+name+"\"\r\nContent-Type: application/octet-stream\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                byte[] buffer=new byte[65536];long sent=0,total=task.optLong("size",-1),last=0;int read;
                while((read=input.read(buffer))!=-1){output.write(buffer,0,read);sent+=read;long now=System.currentTimeMillis();if(now-last>500){int progress=total>0?(int)Math.min(99,sent*100/total):0;task.put("progress",progress);Tasks.update(this,task.getString("id"),"uploading",progress,"");broadcast(false);last=now;}}
                output.write(("\r\n--"+boundary+"--\r\n").getBytes(StandardCharsets.UTF_8));output.flush();
            }
            int status=connection.getResponseCode();String body=readResponse(status>=200&&status<300?connection.getInputStream():connection.getErrorStream());JSONObject result=new JSONObject(body);
            if(status<200||status>=300)throw new Exception(result.optString("error","服务返回 "+status));if(!result.has("items"))throw new Exception("服务器响应无效");
        }finally{connection.disconnect();}
    }
    static String readResponse(InputStream stream)throws Exception{if(stream==null)return "{}";try(InputStream input=stream;ByteArrayOutputStream output=new ByteArrayOutputStream()){byte[] buffer=new byte[4096];int read,total=0;while((read=input.read(buffer))!=-1){total+=read;if(total>1024*1024)throw new Exception("响应内容过大");output.write(buffer,0,read);}return output.toString("UTF-8");}}
}
