# Keep WebView JS bridge methods
-keepclassmembers class com.pikadj.web.MainActivity$PikaBridge {
    @android.webkit.JavascriptInterface <methods>;
}
