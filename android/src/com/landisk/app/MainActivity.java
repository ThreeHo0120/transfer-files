package com.landisk.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.provider.OpenableColumns;
import android.database.Cursor;
import android.view.Gravity;
import android.view.View;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

public class MainActivity extends Activity {
    private WebView web;
    private FrameLayout root;
    private LinearLayout queue;
    private TextView errorBanner;
    private final Handler handler = new Handler();
    private String server;
    private boolean receiverRegistered;
    private static final int PICK = 42;
    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (intent.hasExtra("error")) { errorBanner.setText(intent.getStringExtra("error")); errorBanner.setVisibility(View.VISIBLE); }
            renderQueue(false);
            if (intent.getBooleanExtra("complete", false) && web != null) {
                web.evaluateJavascript("(function(){try{if(window.Landisk&&typeof Landisk.refresh==='function'){Landisk.refresh();return true;}if(typeof window.refreshCurrentList==='function'){window.refreshCurrentList();return true;}}catch(e){}return false;})()", new ValueCallback<String>() {
                    @Override public void onReceiveValue(String value) { if (!"true".equals(value)) web.reload(); }
                });
            }
        }
    };
    private final Runnable hideQueue = new Runnable() { @Override public void run() { if (queue != null) queue.setVisibility(View.GONE); } };
    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private GradientDrawable background(int color, int radius) { GradientDrawable drawable = new GradientDrawable(); drawable.setColor(color); drawable.setCornerRadius(dp(radius)); return drawable; }
    private TextView text(String value, int size, int color) { TextView view = new TextView(this); view.setText(value); view.setTextSize(size); view.setTextColor(color); return view; }
    private Button button(String value) { Button view = new Button(this); view.setText(value); view.setTextColor(Color.rgb(183,205,183)); view.setTextSize(13); view.setAllCaps(false); view.setBackground(background(Color.rgb(39,44,40),8)); return view; }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(20,23,21)); getWindow().setNavigationBarColor(Color.rgb(20,23,21));
        server = Tasks.preferences(this).getString("server", "");
        // 不在 onCreate 清理 pendingSelection，系统回传选择结果可能在其后到达。
        showShell();
        if (server.length() == 0) connectionDialog(); else loadServer();
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 70);
    }
    @Override protected void onStart() {
        super.onStart(); IntentFilter filter = new IntentFilter(Tasks.ACTION);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED); else registerReceiver(receiver, filter);
        receiverRegistered = true; renderQueue(false);
        try { JSONArray savedTasks = Tasks.read(this);
            for (int index=0;index<savedTasks.length();index++) { JSONObject task=savedTasks.optJSONObject(index); if(task!=null && "waiting".equals(task.optString("status"))) { startForegroundService(new Intent(this,UploadService.class)); renderQueue(true); break; } }
        } catch (Exception error) { errorBanner.setText(error.getMessage()); errorBanner.setVisibility(View.VISIBLE); }
        if(web != null) web.evaluateJavascript("if(window.Landisk)Landisk.refresh()",null);
    }
    @Override protected void onStop() { if (receiverRegistered) { unregisterReceiver(receiver); receiverRegistered = false; } super.onStop(); }
    @Override protected void onDestroy() { handler.removeCallbacksAndMessages(null); if (web != null) web.destroy(); super.onDestroy(); }
    private void showShell() {
        root = new FrameLayout(this); root.setBackgroundColor(Color.rgb(24,27,25)); root.setFitsSystemWindows(true); setContentView(root);
        LinearLayout layout = new LinearLayout(this); layout.setOrientation(LinearLayout.VERTICAL); root.addView(layout, new FrameLayout.LayoutParams(-1,-1));
        LinearLayout top = new LinearLayout(this); top.setGravity(Gravity.CENTER_VERTICAL); top.setPadding(dp(16),dp(4),dp(8),dp(4)); top.setBackgroundColor(Color.rgb(20,23,21));
        TextView brand = text("方寸",20,Color.rgb(238,239,232)); brand.setTypeface(null,Typeface.BOLD); top.addView(brand,new LinearLayout.LayoutParams(0,dp(44),1));
        Button showQueue = button("队列"); top.addView(showQueue,new LinearLayout.LayoutParams(dp(62),dp(38))); showQueue.setOnClickListener(new View.OnClickListener(){ @Override public void onClick(View view){renderQueue(true);} });
        Button settings = button("⚙"); LinearLayout.LayoutParams settingsParams = new LinearLayout.LayoutParams(dp(48),dp(38)); settingsParams.leftMargin=dp(8); top.addView(settings,settingsParams); settings.setContentDescription("更换服务器"); settings.setOnClickListener(new View.OnClickListener(){ @Override public void onClick(View view){connectionDialog();} });
        layout.addView(top);
        errorBanner = text("",12,Color.WHITE); errorBanner.setBackgroundColor(Color.rgb(125,41,37)); errorBanner.setPadding(dp(12),dp(9),dp(12),dp(9)); errorBanner.setVisibility(View.GONE); layout.addView(errorBanner);
        web = new WebView(this); web.setBackgroundColor(Color.rgb(24,27,25)); layout.addView(web,new LinearLayout.LayoutParams(-1,0,1));
        web.getSettings().setJavaScriptEnabled(true); web.getSettings().setDomStorageEnabled(true); web.getSettings().setCacheMode(android.webkit.WebSettings.LOAD_NO_CACHE); web.getSettings().setAllowFileAccess(false); web.getSettings().setAllowContentAccess(false); web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW); web.clearCache(true);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                if (!request.getUrl().toString().startsWith(server + "/")) { Toast.makeText(MainActivity.this,"请在浏览器中打开外部链接",Toast.LENGTH_SHORT).show(); return true; } return false;
            }
            @Override public void onPageFinished(WebView view,String url){
                view.evaluateJavascript("(function(){if(window.Landisk)Landisk.nativeMode();document.querySelectorAll('[data-native-upload],#fab,.fab').forEach(function(el){el.style.setProperty('display','none','important')});if('serviceWorker' in navigator)navigator.serviceWorker.getRegistrations().then(function(r){r.forEach(function(w){w.unregister()})});if('caches' in window)caches.keys().then(function(k){k.forEach(function(v){caches.delete(v)})});})()",null);
            }
        });
        web.setWebChromeClient(new WebChromeClient(){ @Override public boolean onConsoleMessage(ConsoleMessage message){ android.util.Log.d("LandiskWebView",message.message()); if(message.messageLevel()==ConsoleMessage.MessageLevel.ERROR){errorBanner.setText("页面错误："+message.message());errorBanner.setVisibility(View.VISIBLE);}return true;} });
        web.setDownloadListener(new android.webkit.DownloadListener(){ @Override public void onDownloadStart(String url,String userAgent,String disposition,String mime,long length){ download(url,disposition,mime); } });
        Button plus = button("＋"); plus.setTextSize(28); plus.setTextColor(Color.rgb(36,52,40)); plus.setBackground(background(Color.rgb(183,205,183),15)); plus.setContentDescription("上传文件");
        FrameLayout.LayoutParams plusParams = new FrameLayout.LayoutParams(dp(52),dp(52),Gravity.BOTTOM|Gravity.RIGHT); plusParams.setMargins(0,0,dp(20),dp(84)); root.addView(plus,plusParams);
        plus.setOnClickListener(new View.OnClickListener(){ @Override public void onClick(View view){ if(server.length()==0){connectionDialog();return;} new AlertDialog.Builder(MainActivity.this).setTitle("选择文件来源").setItems(new String[]{"相册 · 图片与视频","文件 · 任意格式"},new android.content.DialogInterface.OnClickListener(){ @Override public void onClick(android.content.DialogInterface dialog,int which){readTarget(which,0);} }).show(); } });
        queue = new LinearLayout(this); queue.setOrientation(LinearLayout.VERTICAL); queue.setPadding(dp(16),dp(12),dp(12),dp(12)); queue.setBackground(background(Color.rgb(32,36,32),12)); queue.setVisibility(View.GONE);
        FrameLayout.LayoutParams queueParams = new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM); queueParams.setMargins(dp(14),0,dp(14),dp(145)); root.addView(queue,queueParams);
    }
    private void loadServer(){errorBanner.setVisibility(View.GONE); web.clearCache(true); web.loadUrl(server+"/?app=1&v=11200");}
    private boolean validIp(String value){
        String[] parts=value.split("\\."); if(parts.length!=4)return false; int[] numbers=new int[4];
        try{for(int i=0;i<4;i++){if(!parts[i].matches("[0-9]{1,3}"))return false;numbers[i]=Integer.parseInt(parts[i]);if(numbers[i]>255)return false;}}catch(Exception error){return false;}
        return numbers[0]==10 || (numbers[0]==192&&numbers[1]==168) || (numbers[0]==172&&numbers[1]>=16&&numbers[1]<=31);
    }
    private void connectionDialog(){
        LinearLayout form=new LinearLayout(this);form.setOrientation(LinearLayout.VERTICAL);form.setPadding(dp(24),dp(8),dp(24),dp(4));
        final EditText ip=new EditText(this);ip.setSingleLine(true);ip.setHint("电脑的局域网 IP，例如 192.168.1.8");ip.setInputType(android.text.InputType.TYPE_CLASS_PHONE); form.addView(ip);
        final EditText port=new EditText(this);port.setSingleLine(true);port.setHint("端口，默认 6100");port.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);port.setText("6100");form.addView(port);
        if(server.length()>0){Uri uri=Uri.parse(server);ip.setText(uri.getHost());port.setText(String.valueOf(uri.getPort()));}
        final TextView hint=text("手机和电脑须连接同一局域网。",12,Color.rgb(149,159,149));form.addView(hint);
        final AlertDialog dialog=new AlertDialog.Builder(this).setTitle("连接你的网盘").setView(form).setNegativeButton("取消",null).setPositiveButton("连接",null).create();
        dialog.setOnShowListener(new android.content.DialogInterface.OnShowListener(){ @Override public void onShow(android.content.DialogInterface ignored){ dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(new View.OnClickListener(){ @Override public void onClick(View view){
            final String host=ip.getText().toString().trim();int number;try{number=Integer.parseInt(port.getText().toString());}catch(Exception error){hint.setText("请输入有效端口。");return;}
            if(!validIp(host)||number<1024||number>65535){hint.setText("请输入有效的局域网 IPv4 和 1024–65535 端口。");return;}
            final String target="http://"+host+":"+number;dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);hint.setText("正在探测服务…");
            new Thread(new Runnable(){ @Override public void run(){String error=null;HttpURLConnection connection=null;try{connection=(HttpURLConnection)new URL(target+"/api/status").openConnection();connection.setConnectTimeout(5000);connection.setReadTimeout(5000);connection.setInstanceFollowRedirects(false);if(connection.getResponseCode()!=200)throw new Exception("服务返回 "+connection.getResponseCode());String body=UploadService.readResponse(connection.getInputStream());JSONObject status=new JSONObject(body);if(!status.has("workspaceReady"))throw new Exception("此地址不是方寸服务");if(!status.optBoolean("workspaceReady"))throw new Exception("服务已连接，但工作区不可达");}catch(Exception failure){error=failure.getMessage();}finally{if(connection!=null)connection.disconnect();}final String message=error;runOnUiThread(new Runnable(){ @Override public void run(){if(isFinishing()||isDestroyed())return;dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);if(message!=null){hint.setText("连接失败："+message+"。请检查 IP、Wi-Fi 和防火墙。");return;}server=target;Tasks.preferences(MainActivity.this).edit().putString("server",server).commit();loadServer();dialog.dismiss();} });} }).start();
        } });} });dialog.show();
    }
    private void readTarget(final int source,final int retry){
        String script="(function(){try{if(window.Landisk&&Landisk.getState)return JSON.stringify(Landisk.getState());var active=document.querySelector('#navigation .active,[data-region].active,[data-tab].active,[aria-selected=true]');var region=active&&(active.getAttribute('data-page')||active.getAttribute('data-region')||active.getAttribute('data-tab'));var crumb=document.querySelector('#breadcrumbs [data-directory]:last-child,[data-current-path]');if(region)return JSON.stringify({region:region==='files'||region==='permanent'?'permanent':'temp',path:crumb?(crumb.getAttribute('data-directory')||crumb.getAttribute('data-current-path')||''):''});}catch(e){}return null;})()";
        web.evaluateJavascript(script,new ValueCallback<String>(){ @Override public void onReceiveValue(String value){
            try{Object decoded=new JSONTokener(value).nextValue();if(decoded instanceof String){JSONObject target=new JSONObject((String)decoded);startPicker(source,target);return;}}catch(Exception error){android.util.Log.d("LandiskApp","页面状态读取失败",error);}
            if(retry<2){handler.postDelayed(new Runnable(){ @Override public void run(){readTarget(source,retry+1);} },150);}else{Toast.makeText(MainActivity.this,"页面状态未读到，上传到临时中转",Toast.LENGTH_LONG).show();startPicker(source,new JSONObject());}
        } });
    }
    private void startPicker(int source,JSONObject target){
        try{
            JSONObject pending=new JSONObject();pending.put("server",server);pending.put("region","permanent".equals(target.optString("region"))?"permanent":"temp");pending.put("path",target.optString("path",""));pending.put("createdAt",System.currentTimeMillis());
            if(!Tasks.preferences(this).edit().putString("pendingSelection",pending.toString()).commit()){Toast.makeText(this,"任务无法保存，请检查手机空间",Toast.LENGTH_LONG).show();return;}
            Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType("*/*");intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);if(source==0)intent.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/*","video/*"});startActivityForResult(intent,PICK);
        }catch(Exception error){Toast.makeText(this,"无法打开文件选择器："+error.getMessage(),Toast.LENGTH_LONG).show();}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);if(request!=PICK)return;
        String saved=Tasks.preferences(this).getString("pendingSelection",null);
        if(result!=RESULT_OK||data==null){Tasks.preferences(this).edit().remove("pendingSelection").commit();return;}
        if(saved==null){Toast.makeText(this,"上传任务丢失，请重新选择文件",Toast.LENGTH_LONG).show();return;}
        try{
            JSONObject target=new JSONObject(saved);JSONArray tasks=new JSONArray();
            int count=data.getClipData()!=null?data.getClipData().getItemCount():data.getData()!=null?1:0;
            for(int index=0;index<count;index++){
                Uri uri=data.getClipData()!=null?data.getClipData().getItemAt(index).getUri():data.getData();
                try{getContentResolver().takePersistableUriPermission(uri,data.getFlags()&Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(SecurityException error){android.util.Log.w("LandiskApp","选择器未提供持久读取权限",error);}
                String name="文件";long size=-1;Cursor cursor=getContentResolver().query(uri,null,null,null,null);try{if(cursor!=null&&cursor.moveToFirst()){int nameColumn=cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME),sizeColumn=cursor.getColumnIndex(OpenableColumns.SIZE);if(nameColumn>=0)name=cursor.getString(nameColumn);if(sizeColumn>=0&&!cursor.isNull(sizeColumn))size=cursor.getLong(sizeColumn);}}finally{if(cursor!=null)cursor.close();}
                JSONObject task=new JSONObject(target.toString());task.put("id",UUID.randomUUID().toString());task.put("uri",uri.toString());task.put("name",name);task.put("size",size);task.put("status","waiting");task.put("progress",0);task.put("error","");tasks.put(task);
            }
            Tasks.append(this,tasks);Tasks.preferences(this).edit().remove("pendingSelection").commit();
            startForegroundService(new Intent(this,UploadService.class));renderQueue(true);
        }catch(Exception error){Toast.makeText(this,"选择结果保存失败："+error.getMessage(),Toast.LENGTH_LONG).show();}
    }
    private void renderQueue(boolean show){
        if(queue==null)return;handler.removeCallbacks(hideQueue);queue.removeAllViews();JSONArray tasks;
        try { tasks=Tasks.read(this); } catch(Exception error) { queue.addView(text(error.getMessage(),12,Color.rgb(227,163,154))); queue.setVisibility(View.VISIBLE); return; }
        boolean active=false;
        LinearLayout head=new LinearLayout(this);head.setGravity(Gravity.CENTER_VERTICAL);head.addView(text("上传队列",14,Color.rgb(238,239,232)),new LinearLayout.LayoutParams(0,dp(40),1));Button close=button("×");close.setTextSize(24);head.addView(close,new LinearLayout.LayoutParams(dp(48),dp(44)));close.setOnClickListener(new View.OnClickListener(){@Override public void onClick(View view){queue.setVisibility(View.GONE);} });queue.addView(head);
        ScrollView scroll=new ScrollView(this);LinearLayout list=new LinearLayout(this);list.setOrientation(LinearLayout.VERTICAL);scroll.addView(list);queue.addView(scroll,new LinearLayout.LayoutParams(-1,dp(Math.min(220,Math.max(70,tasks.length()*75)))));
        if(tasks.length()==0)list.addView(text("还没有上传任务",12,Color.rgb(149,159,149)));
        for(int index=Math.max(0,tasks.length()-30);index<tasks.length();index++){
            JSONObject task=tasks.optJSONObject(index);if(task==null)continue;String status=task.optString("status");active|="uploading".equals(status)||"waiting".equals(status);
            LinearLayout row=new LinearLayout(this);row.setOrientation(LinearLayout.VERTICAL);row.setPadding(0,dp(8),0,dp(10));
            String marker="done".equals(status)?" ✓":"failed".equals(status)?" ✕":"uploading".equals(status)?" "+task.optInt("progress")+"%":" · 等待";
            TextView name=text(task.optString("name")+marker,12,Color.rgb(238,239,232));name.setSingleLine(true);name.setEllipsize(android.text.TextUtils.TruncateAt.END);row.addView(name);
            ProgressBar progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);progress.setMax(100);progress.setProgress(task.optInt("progress"));row.addView(progress,new LinearLayout.LayoutParams(-1,dp(7)));
            String info="failed".equals(status)?task.optString("error"):"temp".equals(task.optString("region"))?"临时中转":("文件空间 / "+task.optString("path"));row.addView(text(info,10,"failed".equals(status)?Color.rgb(227,163,154):Color.rgb(149,159,149)));list.addView(row);
        }
        if(show)queue.setVisibility(View.VISIBLE);if(!active)handler.postDelayed(hideQueue,30000);
    }
    private void download(String url,String disposition,String mime){
        try{if(!url.startsWith(server+"/"))throw new Exception("只允许下载当前服务器的文件");String name=android.webkit.URLUtil.guessFileName(url,disposition,mime);try{int offset=disposition.indexOf("filename*=UTF-8''");if(offset>=0)name=java.net.URLDecoder.decode(disposition.substring(offset+17).split(";")[0],"UTF-8");}catch(Exception ignored){}name=name.replaceAll("[\\\\/:*?\"<>|]","_");DownloadManager.Request request=new DownloadManager.Request(Uri.parse(url));request.setTitle(name);request.setMimeType(mime);request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS,name);((DownloadManager)getSystemService(DOWNLOAD_SERVICE)).enqueue(request);Toast.makeText(this,"已交给系统下载管理器",Toast.LENGTH_SHORT).show();}catch(Exception error){Toast.makeText(this,"下载失败："+error.getMessage(),Toast.LENGTH_LONG).show();}
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("(function(){if(window.Landisk&&Landisk.closePreview)return Landisk.closePreview();var viewer=document.querySelector('dialog#viewer[open]');if(viewer){viewer.close();return true;}return false;})()",new ValueCallback<String>(){ @Override public void onReceiveValue(String value){if("true".equals(value))return;if(web.canGoBack())web.goBack();else MainActivity.super.onBackPressed();} });
    }
}
