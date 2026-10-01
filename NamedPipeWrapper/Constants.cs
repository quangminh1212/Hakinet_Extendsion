using MessagePack;

namespace NamedPipeWrapper
{
    public static class Constants
    {
        public static readonly MessagePackSerializerOptions SerializerOptions =
            MessagePackSerializerOptions.Standard.WithSecurity(MessagePackSecurity.TrustedData);

        public static readonly string PIPE_NAME = "hkn-agent-ipc-name";
    }

    [MessagePackObject]
    public class IpcMessage
    {
        [Key(0)]
        public int clientCode { get; set; }
        [Key(1)]
        public int serverCode { get; set; }
        [Key(2)]
        public string clientMessage { get; set; }
        [Key(3)]
        public string serverMessage { get; set; }
        [Key(4)]
        public string correlationId { get; set; }
    }

    public enum IPC_CODE_REQUEST : int
    {
        NEED_DEVICE_PAIR = 1,
        DEVICE_PAIR,
        LOCKED,
        UNLOCKED,
        BLOCK,
        APP,
        WEB,
        SAFE_SEARCH,
        EXTRA_TIME,
        GET_TIME_REMAINING,
        TIME_UPDATE_AVAILABLE,
        TIMESUP_10MIN,
        LOAD_QUEST,
        QUEST_DONE,
        LOAD_ACTIVITY_HISTORY,
        LOAD_REQUEST_TIME,
        ACTIVITY_UPDATE_AVAILABLE,
        QUEST_UPDATE_AVAILABLE,
        APP_BLOCKED,
        HAS_PERMISSION,
        ROUTINE_UPCOMING,      // Cảnh báo kịch bản sắp kích hoạt (5 phút trước)
        ROUTINE_ACTIVATED,     // Thông báo kịch bản vừa được kích hoạt

        DISPLAY_STATE_CHANGED,
        ROUTINE_ENDING,        // Cảnh báo kịch bản sắp kết thúc (5 phút trước)

        CLIENT_EXIT = 100,
        DEVICE_UNPAIRED = 101,
        KILL_UI_PROCESS = 102,  // clientMessage = PID (string); service kills the agent-ui zombie on behalf of the user
        LOGOFF = 103,           // explicit logoff/session-end signal from UI; do not collapse into LOCKED
        FORCE_BLOCK_NAVIGATE = 104,  // service -> UI: force browser to navigate to block page; serverMessage = blockPageUrl
        // Service -> UI: capture the current interactive desktop.  The UI returns
        // the JPEG as base64 with the same correlationId; the service performs
        // encryption and upload because it owns the MQTT/R2 credentials.
        CAPTURE_SCREENSHOT = 105,
        // UI -> service: pause instant-lock enforcement for one minute while
        // block_device=1 remains set by the parent/server.
        TEMPORARY_DEVICE_UNLOCK_ARM = 106,
        // UI -> service: the interactive foreground tracker reports the URL.
        // Keep this separate from WEB, which is also used by the browser
        // extension/native host and must not keep a foreground timeline alive.
        WEB_FOREGROUND = 107,
    }

    public class QuestItem
    {
        public required int id { get; set; }
        public string? name { get; set; }
        public string? description { get; set; }  // Task description from server
        public long time_add { get; set; }  // Time in milliseconds
        public int status { get; set; }  // 0: pending, 1: completed, 2: approved
        
        // Helper method to format time reward
        public string GetTimeRewardText()
        {
            if (time_add <= 0) return "";
            
            // Convert from milliseconds to minutes
            long totalMinutes = time_add / 60000;
            
            if (totalMinutes >= 60)
            {
                long hours = totalMinutes / 60;
                long minutes = totalMinutes % 60;
                if (minutes > 0)
                    return $"+{hours}g{minutes}p";
                else
                    return $"+{hours}g";
            }
            else
            {
                return $"+{totalMinutes}p";
            }
        }
    }

    /// <summary>
    /// Lý do BLOCK IPC được gửi từ service → UI.
    /// Truyền qua IpcMessage.serverMessage để UI hiển thị đúng ngay lập tức
    /// mà không cần chờ server poll.
    /// </summary>
    public static class BlockReasonConstants
    {
        /// <summary>Bị khóa tức thì bởi parent (block_device=1)</summary>
        public const string InstantLock = "__INSTANT_LOCK__";
        /// <summary>Hết giờ sử dụng trong ngày (time_expired)</summary>
        public const string TimeExpired = "__TIME_EXPIRED__";
        // Routine lock: serverMessage = tên routine (e.g. "Giờ đi ngủ")
        // không cần constant riêng vì dùng tên trực tiếp
    }

    public class TimeRemainingInfo
    {
        public bool IsPaired { get; set; }   // Chỉ có quota hợp lệ sau khi thiết bị đã ghép nối
        public int TimeRemaining { get; set; }  // Thời gian còn lại (giây)
        public int TimeUsed { get; set; }       // Thời gian đã sử dụng (giây)
        public int TimeLimit { get; set; }      // Giới hạn thời gian (giây)
        public bool IsUnlimited { get; set; }   // Không giới hạn thời gian
        public DateTime LastUpdated { get; set; } // Thời gian cập nhật cuối
        public int BaseTimeLimit { get; set; }
        public int ExtraTimeDelta { get; set; }
        public string? ActiveRoutineName { get; set; }  // Tên kịch bản đang active (null = không có)
        public bool IsInstantLocked { get; set; }  // Đang bị khóa tức thì bởi parent (block_device=1), phân biệt với hết giờ thật
        public bool IsTemporaryDeviceUnlockActive { get; set; }  // Đang trong thời gian tạm mở khóa 1 phút
    }

    public class ActivityHistoryItem
    {
        public string Id { get; set; } = string.Empty;
        public string Type { get; set; } = string.Empty;
        public string Prefix { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public string AccentColor { get; set; } = string.Empty;
        public string IconKey { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public long Timestamp { get; set; }
    }

    public class RequestTimeItem
    {
        public required int id { get; set; }
        public int child_id { get; set; }
        public string? name { get; set; }
        public string? description { get; set; }
        public long time_add { get; set; }  // Time in milliseconds
        public int status { get; set; }  // 0: pending, 1: approved, 2: rejected
        public string? created_at { get; set; }
        public string? updated_at { get; set; }
        public int type { get; set; }  // 0: time request, 1: task request
        
        // Helper method to format time reward
        public string GetTimeRewardText()
        {
            if (time_add <= 0) return "";
            
            // Convert from milliseconds to minutes
            long totalMinutes = time_add / 60000;
            
            if (totalMinutes >= 60)
            {
                long hours = totalMinutes / 60;
                long minutes = totalMinutes % 60;
                if (minutes > 0)
                    return $"+{hours}g{minutes}p";
                else
                    return $"+{hours}g";
            }
            else
            {
                return $"+{totalMinutes}p";
            }
        }
    }
}
