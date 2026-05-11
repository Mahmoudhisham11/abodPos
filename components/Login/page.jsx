'use client';
import styles from "./styles.module.css";
import Image from "next/image";
import logo from "../../public/images/logo.png"
import { useState } from "react";
import { db } from "@/app/firebase";
import { addDoc, collection, getDocs, query, where } from "firebase/firestore";
import { ROUTE_OVERRIDES_STORAGE_KEY } from "@/lib/routeAccess";
import { HiOutlineLockClosed, HiOutlineEye, HiOutlineEyeSlash } from "react-icons/hi2";
import { HiOutlineEnvelope } from "react-icons/hi2";
import { IoStorefrontOutline } from "react-icons/io5";

function Login() {
    const [creat, setCreat] = useState(false)
    const [loginEmail, setLoginEmail] = useState('')
    const [loginPassword, setLoginPassword] = useState('')
    const [createName, setCreateName] = useState('')
    const [createEmail, setCreateEmail] = useState('')
    const [createPassword, setCreatePassword] = useState('')
    const [shop, setShop] = useState('')
    const [showLoginPassword, setShowLoginPassword] = useState(false);
    const [showCreatePassword, setShowCreatePassword] = useState(false);

    // ✅ إنشاء حساب جديد
    const handleCreatAcc = async () => {
        const normalizedName = createName.trim()
        const normalizedEmail = createEmail.trim().toLowerCase()
        const normalizedShop = shop.trim()

        if (!normalizedName) {
            alert("يجب ادخال اسم المستخدم")
            return
        }
        if (!normalizedEmail) {
            alert("يجب ادخال البريد الإلكتروني")
            return
        }
        if (!createPassword) {
            alert("يجب ادخال كلمة المرور")
            return
        }
        if (!normalizedShop) {
            alert("يجب ادخال اسم الفرع")
            return
        }

        const q = query(collection(db, 'abodUsers'), where('email', '==', normalizedEmail))
        const querySnapshot = await getDocs(q)

        if (querySnapshot.empty) {
            await addDoc(collection(db, 'abodUsers'), {
                name: normalizedName,
                email: normalizedEmail,
                password: createPassword,
                shop: normalizedShop,
                role: 'cashier',
                isSubscribed: false
            })
            alert("✅ تم انشاء حساب للمستخدم")
            setCreateName('')
            setCreateEmail('')
            setCreatePassword('')
            setShop('')
        } else {
            alert('❌ البريد الإلكتروني مستخدم بالفعل')
        }
    }

    // ✅ تسجيل الدخول
    const handleLogin = async () => {
        const normalizedEmail = loginEmail.trim().toLowerCase()

        if (!normalizedEmail) {
            alert('❌ يجب إدخال البريد الإلكتروني')
            return
        }

        if (!loginPassword) {
            alert('❌ يجب إدخال كلمة المرور')
            return
        }

        const q = query(collection(db, 'abodUsers'), where('email', '==', normalizedEmail))
        const querySnapshot = await getDocs(q)

        if (querySnapshot.empty) {
            alert('❌ البريد الإلكتروني غير صحيح')
        } else {
            const userDoc = querySnapshot.docs[0]
            const userData = userDoc.data()

            if (userData.password !== loginPassword) {
                alert("❌ كلمة المرور غير صحيحة")
            } else {
                if (userData.isSubscribed === false) {
                    alert('⚠️ يجب تفعيل البرنامج اولا برجاء التواصل مع المطور')
                } else {
                    if (typeof window !== 'undefined') {
                        const normalizedUserShop = (userData.shop || '').trim()
                        localStorage.setItem('userName', userData.name || '')
                        localStorage.setItem('shop', normalizedUserShop)
                        localStorage.setItem('role', userData.role || 'cashier')
                        localStorage.setItem('email', userData.email || normalizedEmail)
                        const ro = userData.routeOverrides
                        if (ro && typeof ro === 'object' && !Array.isArray(ro) && Object.keys(ro).length > 0) {
                            localStorage.setItem(ROUTE_OVERRIDES_STORAGE_KEY, JSON.stringify(ro))
                        } else {
                            localStorage.removeItem(ROUTE_OVERRIDES_STORAGE_KEY)
                        }
                        window.location.href = '/'
                    }
                }
            }
        }
    }

    return (
        <div className={styles.loginContainer}>
            <div className={styles.backgroundPattern}></div>
            
            <div className={styles.loginCard}>
                <div className={styles.logoContainer}>
                    <div className={styles.logoWrapper}>
                        <div className={styles.logoCircle}></div>
                        <div className={styles.imageContaienr}>
                            <Image src={logo} fill style={{ objectFit: 'cover' }} className={styles.logoImage} alt="logoImage" />
                        </div>
                    </div>
                </div>

                {/* تسجيل الدخول */}
                <div className={styles.loginContent} style={{ display: creat ? 'none' : 'flex' }}>
                    <h1 className={styles.welcomeTitle}>مرحبا بعودتك</h1>
                    <p className={styles.switchText}>
                        ليس لديك حساب بعد؟{' '}
                        <button className={styles.switchLink} onClick={() => setCreat(true)}>
                            إنشاء حساب جديد
                        </button>
                    </p>

                    <div className={styles.inputs}>
                        <div className={styles.inputWrapper}>
                            <HiOutlineEnvelope className={styles.inputIcon} />
                            <input 
                                type="email" 
                                value={loginEmail}
                                placeholder="البريد الإلكتروني"
                                onChange={(e) => setLoginEmail(e.target.value)}
                                className={styles.input}
                            />
                        </div>
                        <div className={styles.inputWrapper}>
                            <HiOutlineLockClosed className={styles.inputIcon} />
                            <input 
                                type={showLoginPassword ? "text" : "password"} 
                                value={loginPassword}
                                placeholder="كلمة المرور" 
                                onChange={(e) => setLoginPassword(e.target.value)}
                                className={styles.input}
                            />
                            <button
                                type="button"
                                className={styles.passwordToggle}
                                onClick={() => setShowLoginPassword((prev) => !prev)}
                                aria-label={showLoginPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                            >
                                {showLoginPassword ? <HiOutlineEyeSlash /> : <HiOutlineEye />}
                            </button>
                        </div>
                        <button className={styles.loginBtn} onClick={handleLogin}>
                            تسجيل الدخول
                        </button>
                    </div>
                </div>

                {/* إنشاء حساب */}
                <div className={styles.loginContent} style={{ display: creat ? 'flex' : 'none' }}>
                    <h1 className={styles.welcomeTitle}>إنشاء حساب جديد</h1>
                    <p className={styles.switchText}>
                        لديك حساب بالفعل؟{' '}
                        <button className={styles.switchLink} onClick={() => setCreat(false)}>
                            تسجيل الدخول
                        </button>
                    </p>

                    <div className={styles.inputs}>
                        <div className={styles.inputWrapper}>
                            <HiOutlineEnvelope className={styles.inputIcon} />
                            <input 
                                type="text" 
                                value={createName}
                                placeholder="اسم المستخدم" 
                                onChange={(e) => setCreateName(e.target.value)}
                                className={styles.input}
                            />
                        </div>
                        <div className={styles.inputWrapper}>
                            <HiOutlineEnvelope className={styles.inputIcon} />
                            <input 
                                type="email"
                                value={createEmail}
                                placeholder="البريد الإلكتروني"
                                onChange={(e) => setCreateEmail(e.target.value)}
                                className={styles.input}
                            />
                        </div>
                        <div className={styles.inputWrapper}>
                            <HiOutlineLockClosed className={styles.inputIcon} />
                            <input 
                                type={showCreatePassword ? "text" : "password"} 
                                value={createPassword}
                                placeholder="كلمة المرور" 
                                onChange={(e) => setCreatePassword(e.target.value)}
                                className={styles.input}
                            />
                            <button
                                type="button"
                                className={styles.passwordToggle}
                                onClick={() => setShowCreatePassword((prev) => !prev)}
                                aria-label={showCreatePassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                            >
                                {showCreatePassword ? <HiOutlineEyeSlash /> : <HiOutlineEye />}
                            </button>
                        </div>
                        <div className={styles.inputWrapper}>
                            <IoStorefrontOutline className={styles.inputIcon} />
                            <input 
                                type="text" 
                                value={shop} 
                                placeholder="اسم الفرع" 
                                onChange={(e) => setShop(e.target.value)}
                                className={styles.input}
                            />
                        </div>
                        <p className={styles.switchText}>نوع الحساب الافتراضي: كاشير</p>
                        <button className={styles.loginBtn} onClick={handleCreatAcc}>
                            إنشاء حساب جديد
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default Login;
