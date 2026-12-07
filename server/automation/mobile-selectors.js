/**
 * TikTok 安卓 App 的 UI 选择器（UiAutomator2）。
 *
 * 注意：TikTok 不同版本、不同地区包（musically / aweme）的 resource-id 与
 * content-desc 会变化，以下选择器按常见版本编写，首次接入真机时请根据
 * 实际页面校准；未命中时运行日志会给出提示，不会误触其他区域。
 */
const uia = (value) => ({ using: '-android uiautomator', value });

export const MOBILE_SELECTORS = {
  like: [
    { using: 'accessibility id', value: 'Like' },
    uia('new UiSelector().descriptionMatches("(?i).*(like|点赞).*")'),
    uia('new UiSelector().resourceIdMatches(".*like.*")'),
  ],
  comment: [
    { using: 'accessibility id', value: 'Comment' },
    uia('new UiSelector().descriptionMatches("(?i).*(comment|评论).*")'),
    uia('new UiSelector().resourceIdMatches(".*comment.*")'),
  ],
  commentInput: [
    uia('new UiSelector().className("android.widget.EditText")'),
    uia('new UiSelector().resourceIdMatches(".*(comment|edit).*")'),
  ],
  commentSubmit: [
    { using: 'accessibility id', value: 'Post' },
    { using: 'accessibility id', value: 'Send' },
    uia('new UiSelector().textMatches("(?i).*(post|send|发布|发送).*")'),
    uia('new UiSelector().descriptionMatches("(?i).*(post|send|发布|发送).*")'),
  ],
  searchTab: [
    { using: 'accessibility id', value: 'Search' },
    uia('new UiSelector().descriptionMatches("(?i).*(search|搜索).*")'),
    uia('new UiSelector().textMatches("(?i).*(search|搜索).*")'),
  ],
  searchInput: [
    uia('new UiSelector().className("android.widget.EditText")'),
    uia('new UiSelector().resourceIdMatches(".*search.*")'),
  ],
};
