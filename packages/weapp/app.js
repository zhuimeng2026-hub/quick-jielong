const { RESULT, updateToken } = require("./utils/http")
const { showError, isDev } = require("./utils/util")

const TOKEN = "token"

/**
 * @typedef {Object} TokenBean
 * @property {String} id - 用户ID
 * @property {String} value - 内容
 * @property {Number} expire - 过期
 */

/**
 * 执行微信登录，成功后写入 token 并同步全局UID
 * @returns {Promise<Boolean>} 登录是否成功
 */
const doWithLogin = ()=> new Promise(resolve=>{
    wx.login({success: res=>{
        //发送 res.code 到后台换取 openId, sessionKey, unionId
        RESULT("/common/login", { code: res.code }, d=>{
            /**@type {{data:TokenBean}}*/
            let { data } = d
            if(data.value && data.expire> Date.now()){
                wx.setStorageSync(TOKEN, data)
                updateToken(data.value)
                //登录成功后同步全局UID，否则页面无法判断当前用户是否已参与接龙
                getApp().globalData.uid = data.id
                resolve(true)
            }
            else{
                showError(`后端返回数据格式有误`,`微信自动登录失败`)
                resolve(false)
            }
        }, ()=>resolve(false))
    }, fail: ()=>resolve(false)})
})

App({
    /**
     * 执行登录，流程：
     * 1. 判断本地储存的 token 是否过期
     * 2. 若不过期则继续使用，跳转到 4
     * 3. 若过期则通过 wx.login 获取 code 实现注册及登录，从后端拿到 token
     * 4. 设置请求 token、全局UID
     *
     * 登录是异步的，globalData.loginReady 用于让页面等待登录完成后再读取 uid
     */
    onLaunch() {
        /**@type {TokenBean} */
        let t = wx.getStorageSync(TOKEN)

        if(!t || t.expire<Date.now()){
            this.globalData.loginReady = doWithLogin()
            return this.globalData.loginReady
        }

        this.globalData.uid = t.id
        updateToken(t.value)
        this.globalData.loginReady = Promise.resolve(true)
    },
    globalData: {
        uid: undefined,
        /** @type {Promise<Boolean>} 登录完成的信号 */
        loginReady: Promise.resolve(true),
        version:  isDev? "DEV" : "v26.12.20",
        author: "集成显卡",
        appName:"快接龙",
    }
})
