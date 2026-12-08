import { getActiveLanguage, normalizeLanguage } from "./locale.js";

// Exact messages emitted by Slime / FastAPI. Unknown messages remain intact.
export const API_ERROR_RU = Object.freeze({
    "Request failed": "Ошибка запроса",
    "Session expired": "Сессия истекла",
    "Session refresh failed": "Не удалось обновить сессию",
    "Not authenticated": "Необходимо войти в систему",
    "Unauthorized": "Необходимо войти в систему",
    "Forbidden": "Нет доступа",
    "Permission denied": "Недостаточно прав",
    "Not Found": "Ресурс не найден",
    "Too Many Requests": "Слишком много запросов",
    "Internal Server Error": "Внутренняя ошибка сервера",
    "Invalid username, password, or verification code": "Неверный логин, пароль или код подтверждения",
    "User is inactive": "Учётная запись неактивна",
    "Refresh token required": "Необходимо обновить сессию",
    "Invalid refresh token": "Недействительный токен обновления",
    "Invalid user": "Недействительная учётная запись",
    "Invalid token type": "Недопустимый тип токена",
    "Invalid token payload": "Недействительный токен",
    "Invalid token subject": "Недействительный токен пользователя",
    "Session not found": "Сессия не найдена",
    "Current password is invalid": "Текущий пароль неверен",
    "New password must be different from the current password": "Новый пароль должен отличаться от текущего",
    "Enable 2FA before changing your password": "Включите 2FA перед изменением пароля",
    "Invalid 2FA code": "Неверный код 2FA",
    "Current 2FA code is invalid": "Текущий код 2FA неверен",
    "Invalid OTP code": "Неверный одноразовый код",
    "User with this username already exists": "Пользователь с таким логином уже существует",
    "User not found": "Пользователь не найден",
    "Role with this name already exists": "Роль с таким названием уже существует",
    "Current user role is missing": "У текущего пользователя отсутствует роль",
    "Notification not found": "Уведомление не найдено",
    "Trusted device not found": "Доверенное устройство не найдено",
    "Unknown entity-field subject": "Неизвестный тип сущности",
    "Entity field not found": "Поле сущности не найдено",
    "Taxonomy is inactive": "Классификация неактивна",
    "This subject does not support taxonomy-bound fields": "Эта сущность не поддерживает поля с привязкой к классификации",
    "Field code already exists for this subject": "Поле с таким кодом уже существует для этой сущности",
    "Storage mode cannot be changed after values exist": "Нельзя изменить режим хранения, пока существуют значения",
    "select and multiselect fields require options": "Для выбора одного или нескольких значений необходимо задать варианты",
    "name must not be blank": "Название не должно быть пустым",
    "Unsupported field_type": "Неподдерживаемый тип поля",
    "Unsupported storage_mode": "Неподдерживаемый режим хранения",
    "Field does not apply to the entity taxonomy branch": "Поле неприменимо к ветке классификации сущности",
    "Exact search is disabled for non-searchable encrypted fields": "Точный поиск недоступен для зашифрованных полей без индекса поиска",
    "Group not found": "Группа не найдена",
    "Version not found": "Версия не найдена",
    "Library item not found": "Элемент библиотеки не найден",
    "Storage profile not found": "Профиль хранилища не найден",
    "Storage profile name already exists": "Профиль хранилища с таким названием уже существует",
    "Credential key already exists": "Учётные данные с таким ключом уже существуют",
    "Credential not found": "Учётные данные не найдены",
    "Whitelist item not found": "Элемент списка исключений не найден",
    "Alert rule not found": "Правило оповещения не найдено",
    "Alert channel not found": "Канал оповещения не найден",
    "Employee WebApp session is not valid": "Недействительная сессия Employee WebApp",
    "Employee WebApp user is not active": "Пользователь Employee WebApp неактивен",
    "Telegram inbound queue is unavailable": "Очередь входящих событий Telegram недоступна",
    "Failed to fetch": "Не удалось подключиться к серверу",
    "NetworkError when attempting to fetch resource.": "Не удалось подключиться к серверу",
    "Некорректное значение": "Некорректное значение",
});
const RU_FIELDS = Object.freeze({form:"Форма",code:"Код",field_code:"Код поля",subject_key:"Тип сущности",name:"Название",username:"Логин",password:"Пароль",email:"Электронная почта",description:"Описание",field_type:"Тип поля",storage_mode:"Режим хранения",options:"Варианты",taxonomy_node_id:"Узел классификации",position:"Позиция",title:"Заголовок",key:"Ключ",language:"Язык",limit:"Лимит",offset:"Смещение"});
const EN_FIELDS = Object.freeze({form:"Form",code:"Code",field_code:"Field code",subject_key:"Entity type",name:"Name",username:"Username",password:"Password",email:"Email",description:"Description",field_type:"Field type",storage_mode:"Storage mode",options:"Options",taxonomy_node_id:"Classification node",position:"Position",title:"Title",key:"Key",language:"Language",limit:"Limit",offset:"Offset"});
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
export function translateApiMessage(message, language = getActiveLanguage()) {
    const text = String(message || "Request failed");
    if (normalizeLanguage(language) === "ru") return own(API_ERROR_RU,text) ? API_ERROR_RU[text] : text;
    if (text === "Некорректное значение") return "Invalid value";
    if (text === "Не удалось выполнить запрос") return "Could not complete the request";
    return text;
}
function validationMessage(item, field, language) {
    const ru = normalizeLanguage(language) === "ru";
    const ctx = item.ctx && typeof item.ctx === "object" ? item.ctx : {};
    const bound = (key) => typeof ctx[key] === "number" && Number.isFinite(ctx[key]) ? String(ctx[key]) : null;
    const pair = (a,b) => ru ? a : b;
    const raw = String(item.msg || "Некорректное значение").replace(/^Value error,\s*/i, "");
    switch (item.type) {
        case "missing": return pair("Обязательное поле", "Required field");
        case "string_type": return pair("Ожидается текст", "Text required");
        case "int_type": case "int_parsing": return pair("Ожидается целое число", "Integer required");
        case "float_type": case "float_parsing": case "decimal_parsing": return pair("Ожидается число", "Number required");
        case "bool_type": case "bool_parsing": return pair("Ожидается логическое значение", "Boolean required");
        case "list_type": return pair("Ожидается список", "List required");
        case "date_parsing": case "date_from_datetime_parsing": case "date_type": return pair("Некорректная дата", "Invalid date");
        case "datetime_parsing": case "datetime_from_date_parsing": case "datetime_type": return pair("Некорректная дата или время", "Invalid date or time");
        case "string_too_short": if (bound("min_length") !== null) return pair(`Минимум символов: ${bound("min_length")}`, `Minimum characters: ${bound("min_length")}`); break;
        case "string_too_long": if (bound("max_length") !== null) return pair(`Максимум символов: ${bound("max_length")}`, `Maximum characters: ${bound("max_length")}`); break;
        case "greater_than": if (bound("gt") !== null) return pair(`Значение должно быть больше ${bound("gt")}`, `Must be greater than ${bound("gt")}`); break;
        case "greater_than_equal": if (bound("ge") !== null) return pair(`Минимальное значение: ${bound("ge")}`, `Minimum value: ${bound("ge")}`); break;
        case "less_than": if (bound("lt") !== null) return pair(`Значение должно быть меньше ${bound("lt")}`, `Must be less than ${bound("lt")}`); break;
        case "less_than_equal": if (bound("le") !== null) return pair(`Максимальное значение: ${bound("le")}`, `Maximum value: ${bound("le")}`); break;
        case "string_pattern_mismatch":
            if (["code","field_code"].includes(field) && ctx.pattern === "^[a-z][a-z0-9_]{0,118}[a-z0-9]$|^[a-z]$") {
                return pair("Начните код со строчной латинской буквы. Допустимы строчные латинские буквы, цифры и подчёркивания; последний символ — буква или цифра (до 120 символов).", "Start the code with a lowercase Latin letter. Use lowercase Latin letters, digits and underscores; end with a letter or digit (up to 120 characters).");
            }
            return pair("Значение не соответствует допустимому формату", "Value does not match the required format");
        default: break;
    }
    return translateApiMessage(raw, language);
}
export function normalizeValidationDetail(detail, language = getActiveLanguage()) {
    if (!Array.isArray(detail)) return null;
    const fields = Object.create(null), messages = [];
    const names = normalizeLanguage(language) === "ru" ? RU_FIELDS : EN_FIELDS;
    for (const item of detail) {
        if (!item || typeof item !== "object") continue;
        const loc = Array.isArray(item.loc) ? item.loc.slice() : [];
        if (["body","query","path","header","cookie"].includes(loc[0])) loc.shift();
        const field = loc.length ? String(loc.at(-1)) : "form";
        const label = (loc.length ? loc : ["form"]).map(part => own(names,String(part)) ? names[String(part)] : String(part)).join(" · ");
        const message = validationMessage(item,field,language);
        (fields[field] ||= []).push(message);
        messages.push(`${label}: ${message}`);
    }
    return {fields,messages};
}
export function createApiError(status, data, fallback = "Request failed", language = getActiveLanguage()) {
    const validation = status === 422 ? normalizeValidationDetail(data?.detail,language) : null;
    const statusFallback = fallback === "Request failed" ? ({401:"Unauthorized",403:"Forbidden",404:"Not Found",429:"Too Many Requests",500:"Internal Server Error"}[status] || fallback) : fallback;
    const rawMessage = typeof data?.detail === "string" ? data.detail : data?.detail?.message || data?.detail?.code || data?.message || statusFallback;
    const error = new Error(validation?.messages.length ? validation.messages.join("; ") : translateApiMessage(rawMessage,language));
    error.status = status;
    error.validation = validation;
    error.data = data;
    error.rawMessage = rawMessage;
    return error;
}
