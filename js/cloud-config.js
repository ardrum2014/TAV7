/**
 * 雲端同步設定（Google 帳號登入）
 *
 * 1. 依照「雲端同步設定說明.md」到 Google Cloud 建立 OAuth 用戶端 ID
 * 2. 把用戶端 ID 貼到下面的 googleClientId
 * 3. 上傳到 GitHub 後，側邊欄就會出現「用 Google 帳號同步」按鈕
 *
 * googleClientId 留空時，網站完全不顯示雲端同步功能，其他功能照常使用。
 */
const CLOUD_CONFIG = {
  // 例如：'123456789012-abcdefg.apps.googleusercontent.com'
  googleClientId: '',

  // 只允許這個網域的 Google 帳號登入（填 @ 後面那一段）；留空代表任何 Google 帳號都可以。
  // 啟用雲端同步前，先決定要不要限制只有學校帳號能登入
  allowedDomain: ''
};
