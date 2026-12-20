const { customAlphabet } = require('nanoid')

const nanoidUPER = customAlphabet("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ", 16)

/**
 * 随机生成ID（大写字母+数字）
 * @param {Number} len
 * @returns {String}
 */
exports.uuidUpper = (len=16)=> nanoidUPER(len)

/**
 * 模拟暂停
 * @param {Number} ms - 等待毫秒数
 * @returns {Promise}
 */
exports.sleep = (ms=2000)=> new Promise(ok=> setTimeout(ok, ms))

/**
 * 对字符串打码
 * @param {String} text
 * @param {String} c
 * @returns {String}
 */
exports.maskText = (text, c="*")=>{
    let size = text.length
    if(size <= 1)   return text
    if(size == 2)   return text[0]+c
    let t = Math.ceil(size/3)
    let t2 = Math.floor(size/3)

    return text.substring(0, t) + c.repeat(t2) + text.substring(t+t2)
}

/**
 *
 * @param {Number} day
 * @returns
 */
exports.dayToMS = day=> day*24*60*60*1000
