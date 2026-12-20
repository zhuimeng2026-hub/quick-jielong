const crypto = require('sm-crypto')
const jwt = require('jsonwebtoken')

/**
 * 生成随机密钥（SM3 摘要派生）
 * @returns {String} 32位十六进制字符串
 */
exports.createSm4Key = ()=> crypto.sm3(`${Date.now()}`).substring(8, 40)

/**
 * options 可设置 expiresIn 配置过期
 * @param {*} playload
 * @param {String} key
 * @param {jwt.SignOptions} options
 * @returns {String}
 */
exports.createJwtToken = (playload, key, options={})=> jwt.sign(playload, key, options)

exports.verifyJwtToken = (token, key)=> jwt.verify(token, key)
