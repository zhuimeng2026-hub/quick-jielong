const { datetime } = require("../../utils/date")
const { RESULT } = require("../../utils/http")
const { buildDetailShare } = require("../../utils/tool")
const { ok, warn, showConfirm } = require("../../utils/util")

Page({
    data: {
        showHome: getCurrentPages().length == 0,
        loading: true,
        uid: undefined,
        bean: {},
        items: [],
        joined: false,
        tip:"",
        canJoin: false,
        text: undefined
    },
    onShareAppMessage (){
        let { day, title, id } = this.data.bean
        return buildDetailShare(id, title, day)
    },
    updateBean (bean){
        let text = undefined
        let items = []
        let joined = false
        let uid = this.data.uid
        if(bean.id){
            items = bean.items??[]
            if(bean.mode==0 && bean.quantity<=items.length)
                text = "已达人数上限"
            if(bean.expire){
                bean.expire = datetime(bean.expire)
                if(Date.now()>=bean.expire)
                    text = "已结束"
            }
            if(bean.addOn)  bean.addOn = datetime(bean.addOn)
            delete bean.items
            //必须排除未占用的条目（uid为null），否则 null == undefined 会误判为已参与
            joined = !!uid && items.some(v=>!!v.uid && v.uid==uid)
            if(!joined && !text && bean.mode==0)
                items.push({seq: items.length+1})
        }
        this.setData({ loading:false, bean, text, items, joined, tip:joined?"":"请输入接龙信息" })
    },
    onLoad ({ id }){
        this.setData({ loading: true, showHome: getCurrentPages().length<=1})
        //等待登录完成后再拉取详情，确保能拿到当前用户ID并正确判断是否已参与
        getApp().globalData.loginReady.then(()=>{
            this.setData({ uid: getApp().globalData.uid })
            RESULT(`/detail-${id}`, {}, d=>this.updateBean(d.data))
        })
    },
    afterDeal (obj){
        getApp().globalData.refresh = true
        obj && this.onLoad(obj)
    },
    copyID (){
        wx.setClipboardData({
            data: this.data.bean.id,
            success: ()=> ok(`接龙ID已复制`)
        })
    },
    onInput (e){
        let { items, bean } = this.data
        let { index } = e.currentTarget.dataset
        items[index].content = (e.detail.value||"").trim()
        if(bean.mode == 1){
            //清空其他输入
            items.filter((v,i)=>i!=index && !v.uid).forEach(v=>v.content=undefined)
        }
        this.setData({ items })
    },
    joinDo (e){
        let { items, bean } = this.data
        let entry = items[e.currentTarget.dataset.index]
        if(entry.content?.trim()){
            RESULT(
                "/join",
                { id:bean.id, value:entry.content, eid: entry.id },
                d=>{
                    entry.uid = this.data.uid
                    this.setData({ items, joined: true, tip:'' })
                    ok(`接龙成功`)
                    this.afterDeal()
                },
                ()=>{
                    showConfirm(
                        `接龙参与失败`,
                        `很可能是位置已被他人选中，是否刷新后再来一次？`,
                        ()=>this.onLoad(bean)
                    )
                    return true
                }
            )
        }
        else
            warn(`请输入信息`)
    },
    toCancel (e){
        let { bean } = this.data
        showConfirm(`操作确认`, `取消接龙 ⌈${bean.title}⌋ 吗？`, ()=>{
            RESULT("/cancel", { id: bean.id }, d=>{
                ok(`取消成功`)
                this.afterDeal(bean)
            })
        })
    },
    onBackFail (e){
        //跳转到首页
        wx.redirectTo({ url: '/pages/index/index' })
    }
})
