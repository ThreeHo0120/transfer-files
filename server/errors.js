'use strict';

class AppError extends Error {
  constructor(message, status = 400, code = 'INVALID_REQUEST') {
    super(message); this.status = status; this.code = code;
  }
}

function friendly(error) {
  const messages = {
    EBUSY: '文件正被占用，请关闭正在预览或编辑它的程序后再试。NAS 文件仍被锁定时，可尝试重启服务。',
    EPERM: '无法操作文件：请检查访问权限，或关闭正在占用它的程序。',
    EACCES: '没有访问权限，请检查工作区及 NAS 账户权限。',
    ETXTBSY: '文件正在使用中，请稍后重试。',
    ENOENT: '文件或目录已不存在，请刷新列表。',
    ENOSPC: '磁盘空间不足，请清理空间后再试。',
    EEXIST: '同名文件已存在。',
    ENOTEMPTY: '目录不为空，操作未完成。',
    ECONNRESET: '连接中断，请检查网络后重试。',
    EIO: '读取或写入失败，请检查磁盘和 NAS 连接。'
  };
  return error instanceof AppError ? error.message : messages[error.code] || '操作失败，请检查服务日志后重试。';
}
module.exports = { AppError, friendly };
