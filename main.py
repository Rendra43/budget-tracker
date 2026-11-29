import threading
import time
import os
from kivy.app import App
from kivy.uix.widget import Widget
from kivy.clock import Clock
from jnius import autoclass
from android.runnable import run_on_ui_thread

# Import aplikasi Flask kamu
from app_android import app

# Jalankan Flask di background thread
def run_flask():
    app.run(host='127.0.0.1', port=5000, debug=False, use_reloader=False)

threading.Thread(target=run_flask, daemon=True).start()

class BudgetTrackerApp(App):
    def build(self):
        # Beri waktu Flask menyala
        time.sleep(2)
        
        # Buka WebView Android
        WebView = autoclass('android.webkit.WebView')
        WebViewClient = autoclass('android.webkit.WebViewClient')
        activity = autoclass('org.kivy.android.PythonActivity').mActivity
        
        @run_on_ui_thread
        def show_webview():
            webview = WebView(activity)
            webview.getSettings().setJavaScriptEnabled(True)
            webview.getSettings().setDomStorageEnabled(True)
            webview.setWebViewClient(WebViewClient())
            webview.loadUrl("http://127.0.0.1:5000")
            activity.setContentView(webview)
            
        show_webview()
        return Widget()

if __name__ == '__main__':
    BudgetTrackerApp().run()
