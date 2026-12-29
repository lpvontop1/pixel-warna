/* PixelWarna — jni_md.h (Windows x64, MinGW)
   Padanan include/win32/jni_md.h dari OpenJDK untuk jni.h (diambil dari JDK Linux, generik).
   Penulis: zdn_gg */
#ifndef _JNI_MD_H_
#define _JNI_MD_H_
#ifndef __has_attribute
#define __has_attribute(x) 0
#endif
#ifdef _WIN64
#define JNIEXPORT
#define JNIIMPORT
#else
#define JNIEXPORT __declspec(dllexport)
#define JNIIMPORT __declspec(dllimport)
#endif
#define JNICALL __stdcall
typedef int jint;
typedef long long jlong;
typedef signed char jbyte;
typedef unsigned short jchar;
typedef short jshort;
typedef float jfloat;
typedef double jdouble;
typedef unsigned char jboolean;
typedef jint jsize;
#endif /* _JNI_MD_H_ */
